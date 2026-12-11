import React, { useEffect, useMemo, useRef, useState } from 'react';
import jsQR from 'jsqr';
import { BrowserMultiFormatReader } from '@zxing/browser';
import { BarcodeFormat, DecodeHintType } from '@zxing/library';
import {
  Camera,
  Check,
  Flashlight,
  ImageUp,
  Loader2,
  Lock,
  Minus,
  Plus,
  Printer,
  QrCode,
  ScanBarcode,
  Search,
  ShieldCheck,
  Sparkles,
  SwitchCamera,
  Tag,
  Trash2,
  Usb,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import type {
  BillDesignSettings,
  BusinessProfile,
  InventoryItem,
  Invoice,
  Party,
  PaymentMode,
} from '../types/borebill';
import {
  buildDynamicBillUpiUri,
  calculateInvoiceTotals,
  findItemByBarcode,
  formatINR,
  generateEan13Barcode,
} from '../utils/billing';
import type { ConnectedPrinterInfo } from '../utils/printer';
import {
  type ConnectedScannerInfo,
  resolvePreferredBackCameraConstraints,
} from '../utils/scanner';
import {
  isRawUniqueCodeString,
  matchQrToInventory,
  parseScannedQrPayload,
} from '../utils/qrScanner';
import { parsePriceAndProductInput } from '../utils/priceTagParser';
import { normalizeEditableCustomerName } from '../utils/syncUtils';
import { UpiQrSvg } from './BarcodeSvg';

interface CartEntry {
  item: InventoryItem;
  qty: number;
  unitPrice: number;
  gstRate: number;
  discountPct: number;
}

interface BarcodePosViewProps {
  business: BusinessProfile;
  billDesign: BillDesignSettings;
  connectedPrinter: ConnectedPrinterInfo | null;
  connectedScanner: ConnectedScannerInfo | null;
  lastHardwareScan?: { code: string; seq: number } | null;
  items: InventoryItem[];
  parties: Party[];
  onCompletePosSale: (invoice: Invoice, soldLines: { itemId: string; qty: number }[]) => void;
  onQuickAddItem: (item: InventoryItem) => void;
  onOpenPrinterConnect: () => void;
  onOpenScannerConnect: () => void;
  onOpenGstVerify: () => void;
  onBarcodeScanned?: () => void;
}

function playScannerBeep(success = true) {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(success ? 1560 : 420, ctx.currentTime);
    gain.gain.setValueAtTime(0.08, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + (success ? 0.08 : 0.16));
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + (success ? 0.09 : 0.18));
  } catch {
    // AudioContext blocked or unavailable
  }
}

export function BarcodePosView({
  business,
  billDesign,
  connectedPrinter,
  connectedScanner,
  lastHardwareScan,
  items,
  parties,
  onCompletePosSale,
  onQuickAddItem,
  onOpenPrinterConnect,
  onOpenScannerConnect,
  onOpenGstVerify,
  onBarcodeScanned,
}: BarcodePosViewProps) {
  const [barcodeInput, setBarcodeInput] = useState('');
  const [catalogSearch, setCatalogSearch] = useState('');
  const [cart, setCart] = useState<CartEntry[]>([]);
  const [applyGst, setApplyGst] = useState<boolean>(true);
  const [lastScannedItemId, setLastScannedItemId] = useState<string | null>(null);
  const [selectedPartyId, setSelectedPartyId] = useState<string>(
    parties[0]?.id || 'party-walkin'
  );
  const [customerNameInput, setCustomerNameInput] = useState<string>(
    parties[0]?.name || 'Walk-in Cash Customer'
  );
  const [paymentMode, setPaymentMode] = useState<PaymentMode>('upi');
  const [extraDiscount, setExtraDiscount] = useState<number>(0);
  const [tenderedAmount, setTenderedAmount] = useState<string>('');
  const [beepEnabled, setBeepEnabled] = useState<boolean>(true);
  const [scanFeedback, setScanFeedback] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);
  const [cameraOpen, setCameraOpen] = useState<boolean>(false);
  const [continuousScan, setContinuousScan] = useState<boolean>(true);
  const [cameraLastAdded, setCameraLastAdded] = useState<string | null>(null);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [cameraFacing, setCameraFacing] = useState<'environment' | 'user'>('environment');
  const [torchSupported, setTorchSupported] = useState<boolean>(false);
  const [torchOn, setTorchOn] = useState<boolean>(false);
  const cameraStreamRef = useRef<MediaStream | null>(null);
  const lastCameraScanRef = useRef<{ code: string; at: number }>({ code: '', at: 0 });

  // Direct Price Scan & Product Name Bill Entry Area
  const [directName, setDirectName] = useState('');
  const [directPrice, setDirectPrice] = useState('');
  const [directQty, setDirectQty] = useState('1');
  const [directUnit, setDirectUnit] = useState('PCS');
  const [directGst, setDirectGst] = useState(0);
  const [directBarcode, setDirectBarcode] = useState('');
  const [directQrCode, setDirectQrCode] = useState('');
  const [saveToCatalog, setSaveToCatalog] = useState(true);
  const [priceScanBusy, setPriceScanBusy] = useState(false);
  const [priceScanNote, setPriceScanNote] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);
  const directNameRef = useRef<HTMLInputElement | null>(null);
  const directPriceRef = useRef<HTMLInputElement | null>(null);
  const priceTagFileRef = useRef<HTMLInputElement | null>(null);

  // Quick-register unlisted barcode right at the POS counter
  const [unlistedBarcode, setUnlistedBarcode] = useState<string | null>(null);
  const [quickName, setQuickName] = useState('');
  const [quickPrice, setQuickPrice] = useState('');
  const [quickGst, setQuickGst] = useState(5);

  const scanInputRef = useRef<HTMLInputElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const hidBufferRef = useRef<{ code: string; lastTime: number }>({ code: '', lastTime: 0 });
  const previewBillNoRef = useRef<string>(
    `POS-${new Date().getFullYear()}-${String(Math.floor(1000 + Math.random() * 9000))}`
  );

  const defaultWalkinParty = useMemo<Party>(
    () => ({
      id: 'party-walkin',
      ownerId: business.ownerId,
      name: 'Walk-in Cash Customer',
      type: 'customer',
      phone: '',
      gstin: '',
      address: 'Counter POS Billing',
      stateCode: business.stateCode,
      balance: 0,
    }),
    [business.ownerId, business.stateCode]
  );

  const customerParties = useMemo(() => {
    const customers = parties.filter((p) => p.type === 'customer');
    return customers.length > 0 ? customers : [defaultWalkinParty];
  }, [parties, defaultWalkinParty]);

  const selectedParty = useMemo(
    () => customerParties.find((p) => p.id === selectedPartyId) || customerParties[0] || defaultWalkinParty,
    [customerParties, selectedPartyId, defaultWalkinParty]
  );

  const isInterState = Boolean(
    selectedParty && selectedParty.stateCode && selectedParty.stateCode !== business.stateCode
  );

  const gstAllowed = Boolean(business.gstVerified && applyGst);

  const totals = useMemo(() => {
    return calculateInvoiceTotals(
      cart.map((c) => ({
        itemId: c.item.id,
        name: c.item.name,
        barcode: c.item.barcode,
        hsnCode: c.item.hsnCode,
        qty: c.qty,
        unit: c.item.unit,
        rate: c.unitPrice,
        discountPct: c.discountPct,
        gstRate: gstAllowed ? c.gstRate : 0,
      })),
      isInterState,
      extraDiscount
    );
  }, [cart, isInterState, extraDiscount, gstAllowed]);

  const liveDynamicQr = useMemo(() => {
    if (!billDesign.shopUpiId.trim() || totals.grandTotal <= 0) return null;
    return buildDynamicBillUpiUri({
      shopUpiId: billDesign.shopUpiId,
      shopName: business.businessName,
      invoiceNumber: previewBillNoRef.current,
      amount: totals.grandTotal,
    });
  }, [billDesign.shopUpiId, business.businessName, totals.grandTotal]);

  const addItemToCart = (item: InventoryItem, viaBarcode = false) => {
    setCart((prev) => {
      const existing = prev.find((c) => c.item.id === item.id);
      if (existing) {
        return prev.map((c) =>
          c.item.id === item.id ? { ...c, qty: c.qty + 1 } : c
        );
      }
      return [
        ...prev,
        { item, qty: 1, unitPrice: item.salePrice, gstRate: item.gstRate, discountPct: 0 },
      ];
    });
    setLastScannedItemId(item.id);
    setUnlistedBarcode(null);
    setPriceScanNote(null);
    if (beepEnabled) playScannerBeep(true);
    if (viaBarcode) onBarcodeScanned?.();
    setScanFeedback({
      type: 'success',
      message: gstAllowed
        ? `Added to bill: "${item.name}" @ ${formatINR(item.salePrice)} + ${item.gstRate}% GST`
        : `Added to bill: "${item.name}" @ ${formatINR(item.salePrice)}`,
    });
  };

  const processBarcodeString = (raw: string): { matchedItem?: InventoryItem } => {
    const trimmed = raw.trim();
    if (!trimmed) return {};

    // 1. Always check saved Stock first (matches linked QR code, barcode, or SKU)
    // so scanning a saved product QR puts its Product Name on the bill — NEVER the unique number!
    const directMatch = findItemByBarcode(items, trimmed);
    if (directMatch) {
      addItemToCart(directMatch, true);
      setBarcodeInput('');
      scanInputRef.current?.focus();
      return { matchedItem: directMatch };
    }

    // 2. Smart QR decoding for Product JSON QRs, SKUs, or Barcodes embedded in QR codes
    const parsedQr = parseScannedQrPayload(trimmed);
    const qrMatch = matchQrToInventory(parsedQr, items);
    if (qrMatch) {
      addItemToCart(qrMatch, true);
      setBarcodeInput('');
      scanInputRef.current?.focus();
      return { matchedItem: qrMatch };
    }

    // 3. Direct Price Tag / Price-Embedded Barcode / Product QR / MRP Text parsing
    const parsedPrice = parsePriceAndProductInput(trimmed);
    if (parsedPrice.price !== undefined && parsedPrice.price > 0) {
      if (beepEnabled) playScannerBeep(true);
      onBarcodeScanned?.();
      setDirectPrice(String(parsedPrice.price));
      if (parsedPrice.productName && !isRawUniqueCodeString(parsedPrice.productName)) {
        setDirectName(parsedPrice.productName);
      } else {
        setDirectName('');
      }
      if (parsedPrice.barcode) setDirectBarcode(parsedPrice.barcode);
      setDirectQrCode(trimmed);
      if (parsedPrice.unit) setDirectUnit(parsedPrice.unit);
      if (typeof parsedPrice.gstRate === 'number' && business.gstVerified) {
        setDirectGst(parsedPrice.gstRate);
      }
      setBarcodeInput('');
      setUnlistedBarcode(null);
      setPriceScanNote({
        type: 'success',
        text:
          parsedPrice.productName && !isRawUniqueCodeString(parsedPrice.productName)
            ? `Scanned "${parsedPrice.productName}" at ${formatINR(parsedPrice.price)} — press Enter or tap Add to Bill.`
            : `Scanned price ${formatINR(parsedPrice.price)}! Give this product a Name below and tap Add to Bill.`,
      });
      setScanFeedback({
        type: 'success',
        message: `Price ${formatINR(parsedPrice.price)} scanned into Direct Bill Entry below.`,
      });
      window.setTimeout(() => {
        if (!parsedPrice.productName || isRawUniqueCodeString(parsedPrice.productName)) {
          directNameRef.current?.focus();
        }
      }, 40);
      return {};
    }

    if (beepEnabled) playScannerBeep(false);
    const fallbackCode = parsedQr.barcode || parsedQr.sku || trimmed;
    setDirectBarcode(/^[A-Za-z0-9-]{4,32}$/.test(fallbackCode) ? fallbackCode : '');
    setDirectQrCode(trimmed);
    setDirectName(
      parsedQr.productName && !isRawUniqueCodeString(parsedQr.productName)
        ? parsedQr.productName
        : ''
    );
    setUnlistedBarcode(trimmed);
    setQuickName(
      parsedQr.productName && !isRawUniqueCodeString(parsedQr.productName)
        ? parsedQr.productName
        : ''
    );
    setQuickPrice(parsedQr.price !== undefined ? String(parsedQr.price) : '');
    setPriceScanNote({
      type: 'error',
      text: `QR / code not in stock yet. Enter a Product Name & Price below — once saved to stock, future scans will automatically show the Product Name.`,
    });
    setScanFeedback({
      type: 'error',
      message: `Unregistered QR / code scanned. Give it a Product Name & Price below to add to bill & stock.`,
    });
    directNameRef.current?.focus();
    return {};
  };

  const handleDirectBillEntrySubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = directName.trim();
    const numericPrice = Number(directPrice);
    const numericQty = Math.max(1, Number(directQty) || 1);

    if (!cleanName) {
      setPriceScanNote({ type: 'error', text: 'Enter the product name to add this entry to the bill.' });
      directNameRef.current?.focus();
      return;
    }
    if (!Number.isFinite(numericPrice) || numericPrice <= 0) {
      setPriceScanNote({ type: 'error', text: 'Scan or enter a valid price greater than ₹0.' });
      directPriceRef.current?.focus();
      return;
    }

    const code = directBarcode.trim() || generateEan13Barcode();
    const linkedQr = directQrCode.trim();
    const entryItem: InventoryItem = {
      id: `item-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      ownerId: business.ownerId,
      name: cleanName,
      sku: `SKU-${Math.floor(1000 + Math.random() * 9000)}`,
      barcode: code,
      ...(linkedQr ? { qrCode: linkedQr } : {}),
      hsnCode: '2106',
      category: 'Counter Entry',
      unit: directUnit || 'PCS',
      salePrice: Number(numericPrice.toFixed(2)),
      purchasePrice: Number((numericPrice * 0.8).toFixed(2)),
      mrp: Number(numericPrice.toFixed(2)),
      gstRate: business.gstVerified ? directGst : 0,
      stockQty: saveToCatalog ? Math.max(10, numericQty) : 0,
      lowStockAlert: 5,
    };

    if (saveToCatalog) {
      onQuickAddItem(entryItem);
    }

    setCart((prev) => [
      ...prev,
      {
        item: entryItem,
        qty: numericQty,
        unitPrice: entryItem.salePrice,
        gstRate: entryItem.gstRate,
        discountPct: 0,
      },
    ]);
    setLastScannedItemId(entryItem.id);
    setUnlistedBarcode(null);
    if (beepEnabled) playScannerBeep(true);
    setScanFeedback({
      type: 'success',
      message: `Added ${numericQty} × "${entryItem.name}" @ ${formatINR(entryItem.salePrice)} to bill.`,
    });
    setPriceScanNote({
      type: 'success',
      text: `Added "${entryItem.name}" (${formatINR(entryItem.salePrice * numericQty)}) to Current Bill! Ready for next scan.`,
    });
    setDirectName('');
    setDirectPrice('');
    setDirectQty('1');
    setDirectBarcode('');
    setDirectQrCode('');
    directNameRef.current?.focus();
  };

  const scanPriceTagDataUrl = async (dataUrl: string) => {
    setPriceScanBusy(true);
    setPriceScanNote(null);
    try {
      const res = await fetch('/api/scan-price-tag', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ imageDataUrl: dataUrl }),
      });
      const data = (await res.json()) as {
        productName?: string;
        price?: number;
        barcode?: string;
        unit?: string;
        rawText?: string;
        error?: string;
      };
      if (!res.ok) {
        setPriceScanNote({
          type: 'error',
          text: data.error || 'Could not read price tag. Hold the camera closer or type price manually.',
        });
        return;
      }

      if (data.barcode) {
        const matched = findItemByBarcode(items, data.barcode);
        if (matched) {
          addItemToCart(matched, true);
          setCameraOpen(false);
          setPriceScanNote({
            type: 'success',
            text: `Matched "${matched.name}" (${formatINR(matched.salePrice)}) from tag barcode and added to bill!`,
          });
          return;
        }
        setDirectBarcode(data.barcode);
      }

      if (data.price && data.price > 0) setDirectPrice(String(data.price));
      if (data.productName) setDirectName(data.productName);
      if (data.unit) setDirectUnit(data.unit);
      if (beepEnabled) playScannerBeep(true);
      onBarcodeScanned?.();
      setCameraOpen(false);
      setPriceScanNote({
        type: 'success',
        text: data.price
          ? `Scanned price ${formatINR(data.price)}${data.productName ? ` · "${data.productName}"` : ''} — confirm name & click Add to Bill.`
          : `Detected "${data.productName}" — enter price & click Add to Bill.`,
      });
      window.setTimeout(() => {
        if (!data.productName) directNameRef.current?.focus();
        else if (!data.price) directPriceRef.current?.focus();
      }, 60);
    } catch {
      setPriceScanNote({
        type: 'error',
        text: 'Network error while reading price tag photo. Please try again or enter price manually.',
      });
    } finally {
      setPriceScanBusy(false);
    }
  };

  const handleCaptureCameraPriceTag = async () => {
    const v = videoRef.current;
    if (!v || v.readyState < 2 || v.videoWidth === 0) {
      setPriceScanNote({ type: 'error', text: 'Camera is still focusing. Hold steady for 1 second and tap again.' });
      return;
    }
    const maxW = 960;
    const scale = Math.min(1, maxW / v.videoWidth);
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(v.videoWidth * scale);
    canvas.height = Math.round(v.videoHeight * scale);
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(v, 0, 0, canvas.width, canvas.height);
    const dataUrl = canvas.toDataURL('image/jpeg', 0.85);
    await scanPriceTagDataUrl(dataUrl);
  };

  const handlePriceTagPhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    const reader = new FileReader();
    reader.onload = async () => {
      const dataUrl = typeof reader.result === 'string' ? reader.result : '';
      if (!dataUrl) return;

      // Try fast offline barcode/QR decode first before hitting Vision OCR
      try {
        const img = new Image();
        await new Promise<void>((resolve, reject) => {
          img.onload = () => resolve();
          img.onerror = () => reject(new Error('Image load failed'));
          img.src = dataUrl;
        });
        const w = Math.min(900, img.naturalWidth || 900);
        const h = Math.round(((img.naturalHeight || 600) / (img.naturalWidth || 900)) * w);
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        if (ctx) {
          ctx.drawImage(img, 0, 0, w, h);
          const imgData = ctx.getImageData(0, 0, w, h);
          const qr = jsQR(imgData.data, w, h, { inversionAttempts: 'attemptBoth' });
          if (qr?.data) {
            processBarcodeString(qr.data);
            return;
          }
          // Compress photo for fast server MRP tag scan
          const compressed = canvas.toDataURL('image/jpeg', 0.84);
          await scanPriceTagDataUrl(compressed);
          return;
        }
      } catch {
        // fall through to direct scan
      }
      await scanPriceTagDataUrl(dataUrl);
    };
    reader.readAsDataURL(file);
  };

  const handleBarcodeSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    processBarcodeString(barcodeInput);
  };

  // Receive live barcode scans from connected USB Serial / Bluetooth BLE scanner machine
  const lastHandledSeqRef = useRef<number>(0);
  useEffect(() => {
    if (!lastHardwareScan || lastHardwareScan.seq === lastHandledSeqRef.current) return;
    lastHandledSeqRef.current = lastHardwareScan.seq;
    processBarcodeString(lastHardwareScan.code);
  }, [lastHardwareScan]);

  // Global USB / Bluetooth HID barcode gun wedge listener + myBillBook POS shortcuts (F2, F4)
  useEffect(() => {
    const onGlobalKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'F2') {
        e.preventDefault();
        scanInputRef.current?.focus();
        scanInputRef.current?.select();
        return;
      }
      if (e.key === 'F4' && cart.length > 0) {
        e.preventDefault();
        handleCheckout();
        return;
      }

      const target = e.target as HTMLElement | null;
      const isInputFocused =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT');
      if (isInputFocused) return;

      const now = Date.now();
      if (now - hidBufferRef.current.lastTime > 120) {
        hidBufferRef.current.code = '';
      }
      hidBufferRef.current.lastTime = now;

      if (e.key === 'Enter' && hidBufferRef.current.code.length >= 4) {
        const scanned = hidBufferRef.current.code;
        hidBufferRef.current.code = '';
        e.preventDefault();
        processBarcodeString(scanned);
        return;
      }

      if (e.key.length === 1 && /[a-zA-Z0-9-]/.test(e.key)) {
        hidBufferRef.current.code += e.key;
      }
    };

    window.addEventListener('keydown', onGlobalKeyDown);
    return () => window.removeEventListener('keydown', onGlobalKeyDown);
  }, [items, beepEnabled, cart, selectedParty, paymentMode, extraDiscount]);

  const handleTogglePosTorch = async () => {
    const track = cameraStreamRef.current?.getVideoTracks()[0];
    if (!track) return;
    try {
      const next = !torchOn;
      await track.applyConstraints({
        advanced: [{ torch: next } as MediaTrackConstraintSet],
      });
      setTorchOn(next);
    } catch {
      // Torch not supported on this device
    }
  };

  // Mobile Back-Camera 1D Barcode + 2D QR Scanner (ZXing + jsQR + native BarcodeDetector)
  useEffect(() => {
    if (!cameraOpen) {
      setTorchOn(false);
      setTorchSupported(false);
      return;
    }
    let active = true;
    let stream: MediaStream | null = null;
    let timer: number | null = null;
    let zxingControls: { stop: () => void } | null = null;

    async function startCamera() {
      setCameraError(null);
      setTorchOn(false);
      setTorchSupported(false);
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        setCameraError(
          'Camera hardware is unavailable in this browser session. Use a USB/Bluetooth barcode gun or tap a test barcode below.'
        );
        return;
      }
      try {
        const videoConstraints =
          cameraFacing === 'environment'
            ? await resolvePreferredBackCameraConstraints()
            : { facingMode: 'user', width: { ideal: 1280 }, height: { ideal: 720 } };
        try {
          stream = await navigator.mediaDevices.getUserMedia({
            video: videoConstraints,
            audio: false,
          });
        } catch {
          stream = await navigator.mediaDevices.getUserMedia({
            video: { facingMode: cameraFacing === 'environment' ? 'environment' : 'user' },
            audio: false,
          });
        }

        if (!active) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        cameraStreamRef.current = stream;

        // Enable continuous autofocus & detect torch capability on mobile rear camera
        const videoTrack = stream.getVideoTracks()[0];
        if (videoTrack) {
          const caps =
            typeof videoTrack.getCapabilities === 'function'
              ? (videoTrack.getCapabilities() as MediaTrackCapabilities & {
                  torch?: boolean;
                  focusMode?: string[];
                })
              : null;
          if (caps?.torch) setTorchSupported(true);
          if (caps?.focusMode?.includes('continuous')) {
            try {
              await videoTrack.applyConstraints({
                advanced: [{ focusMode: 'continuous' } as MediaTrackConstraintSet],
              });
            } catch {
              // ignore unsupported focus constraint
            }
          }
        }

        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          videoRef.current.setAttribute('playsinline', 'true');
          await videoRef.current.play();
        }

        const handleDecoded = (raw: string) => {
          const clean = raw.trim();
          if (!active || !clean) return;
          const now = Date.now();
          if (
            lastCameraScanRef.current.code === clean &&
            now - lastCameraScanRef.current.at < 1400
          ) {
            return;
          }
          lastCameraScanRef.current = { code: clean, at: now };

          const outcome = processBarcodeString(clean);
          if (outcome.matchedItem && continuousScan) {
            setCameraLastAdded(
              `Added "${outcome.matchedItem.name}" (${formatINR(outcome.matchedItem.salePrice, false)})`
            );
            window.setTimeout(() => {
              setCameraLastAdded((curr) =>
                curr?.includes(outcome.matchedItem!.name) ? null : curr
              );
            }, 1800);
            return;
          }
          active = false;
          setCameraOpen(false);
        };

        // 1. ZXing Multi-Format 1D + 2D Decoder (works on mobile Safari & Android Chrome)
        try {
          const hints = new Map();
          hints.set(DecodeHintType.POSSIBLE_FORMATS, [
            BarcodeFormat.EAN_13,
            BarcodeFormat.EAN_8,
            BarcodeFormat.UPC_A,
            BarcodeFormat.UPC_E,
            BarcodeFormat.CODE_128,
            BarcodeFormat.CODE_39,
            BarcodeFormat.ITF,
            BarcodeFormat.QR_CODE,
          ]);
          hints.set(DecodeHintType.TRY_HARDER, true);
          const reader = new BrowserMultiFormatReader(hints, {
            delayBetweenScanAttempts: 180,
          });
          if (videoRef.current) {
            zxingControls = await reader.decodeFromStream(stream, videoRef.current, (result) => {
              if (result && active) {
                handleDecoded(result.getText());
              }
            });
          }
        } catch {
          // Continue with jsQR + native BarcodeDetector
        }

        const BarcodeDetectorCtor = (
          window as unknown as {
            BarcodeDetector?: new (opts: { formats: string[] }) => {
              detect: (source: HTMLVideoElement) => Promise<{ rawValue: string }[]>;
            };
          }
        ).BarcodeDetector;

        const detector = BarcodeDetectorCtor
          ? new BarcodeDetectorCtor({
              formats: ['ean_13', 'ean_8', 'code_128', 'code_39', 'upc_a', 'upc_e', 'itf', 'qr_code'],
            })
          : null;

        const offscreenCanvas = document.createElement('canvas');

        const scanLoop = async () => {
          if (!active || !videoRef.current) return;
          const v = videoRef.current;

          // 2. Universal jsQR frame scan
          if (v.readyState >= 2 && v.videoWidth > 0 && v.videoHeight > 0) {
            const w = Math.min(640, v.videoWidth);
            const h = Math.round((v.videoHeight / v.videoWidth) * w);
            if (offscreenCanvas.width !== w) offscreenCanvas.width = w;
            if (offscreenCanvas.height !== h) offscreenCanvas.height = h;
            const ctx = offscreenCanvas.getContext('2d', { willReadFrequently: true });
            if (ctx) {
              ctx.drawImage(v, 0, 0, w, h);
              const imgData = ctx.getImageData(0, 0, w, h);
              const decodedQr = jsQR(imgData.data, w, h, {
                inversionAttempts: 'dontInvert',
              });
              if (decodedQr?.data) {
                handleDecoded(decodedQr.data);
                return;
              }
            }
          }

          // 3. Native BarcodeDetector (for 1D barcodes & QR)
          if (detector) {
            try {
              const detected = await detector.detect(v);
              if (detected.length > 0 && detected[0].rawValue) {
                handleDecoded(detected[0].rawValue);
                return;
              }
            } catch {
              // ignore single frame error
            }
          }

          timer = window.setTimeout(scanLoop, 220);
        };
        timer = window.setTimeout(scanLoop, 220);
      } catch {
        if (active) {
          setCameraError(
            'Back camera permission declined or no camera detected. Use your USB/Bluetooth barcode scanner or tap a sample barcode below.'
          );
        }
      }
    }

    void startCamera();

    return () => {
      active = false;
      if (timer) window.clearTimeout(timer);
      try {
        zxingControls?.stop();
      } catch {
        // ignore stop error
      }
      if (stream) stream.getTracks().forEach((t) => t.stop());
      cameraStreamRef.current = null;
    };
  }, [cameraOpen, cameraFacing, continuousScan, items]);

  const handleQuickRegisterAndAdd = (e: React.FormEvent) => {
    e.preventDefault();
    if (!unlistedBarcode || !quickName.trim()) return;
    const price = Number(quickPrice);
    if (!Number.isFinite(price) || price <= 0) return;
    const cleanBarcode = /^[A-Za-z0-9-]{4,32}$/.test(unlistedBarcode)
      ? unlistedBarcode
      : generateEan13Barcode();
    const newItem: InventoryItem = {
      id: `item-${Date.now()}`,
      ownerId: business.ownerId,
      name: quickName.trim(),
      sku: `SKU-${Math.floor(1000 + Math.random() * 9000)}`,
      barcode: cleanBarcode,
      qrCode: unlistedBarcode,
      hsnCode: '2106',
      category: 'Counter Quick-Add',
      unit: 'PCS',
      salePrice: price,
      purchasePrice: Math.round(price * 0.8),
      mrp: price,
      gstRate: quickGst,
      stockQty: 25,
      lowStockAlert: 5,
    };
    onQuickAddItem(newItem);
    addItemToCart(newItem, true);
    setUnlistedBarcode(null);
    setDirectQrCode('');
    setDirectBarcode('');
    setBarcodeInput('');
  };

  const filteredCatalog = useMemo(() => {
    const q = catalogSearch.trim().toLowerCase();
    if (!q) return items;
    return items.filter(
      (i) =>
        i.name.toLowerCase().includes(q) ||
        i.barcode.toLowerCase().includes(q) ||
        i.sku.toLowerCase().includes(q) ||
        i.category.toLowerCase().includes(q)
    );
  }, [items, catalogSearch]);

  const updateQty = (itemId: string, delta: number) => {
    setCart((prev) =>
      prev
        .map((c) => (c.item.id === itemId ? { ...c, qty: c.qty + delta } : c))
        .filter((c) => c.qty > 0)
    );
  };

  const updateUnitPrice = (itemId: string, newPrice: number) => {
    setCart((prev) =>
      prev.map((c) =>
        c.item.id === itemId ? { ...c, unitPrice: Math.max(0, newPrice) } : c
      )
    );
  };

  const updateItemGst = (itemId: string, newGstRate: number) => {
    if (!business.gstVerified) {
      onOpenGstVerify();
      return;
    }
    setCart((prev) =>
      prev.map((c) => (c.item.id === itemId ? { ...c, gstRate: newGstRate } : c))
    );
  };

  const handleCheckout = () => {
    if (cart.length === 0 || !selectedParty) return;
    const isCredit = paymentMode === 'credit';
    const invNum = previewBillNoRef.current;
    const resolvedCustomerName = normalizeEditableCustomerName(
      customerNameInput,
      selectedParty.name
    );
    const newInvoice: Invoice = {
      id: `pos-${Date.now()}`,
      ownerId: business.ownerId,
      invoiceNumber: invNum,
      invoiceType: 'pos_receipt',
      partyId: selectedParty.id,
      partyName: resolvedCustomerName,
      partyGstin: selectedParty.gstin,
      placeOfSupply: selectedParty.stateCode || business.stateCode,
      isInterState,
      date: new Date().toISOString().slice(0, 10),
      status: isCredit ? 'unpaid' : 'paid',
      paymentMode,
      ...totals,
      paidAmount: isCredit ? 0 : totals.grandTotal,
      balanceDue: isCredit ? totals.grandTotal : 0,
      notes: 'Billed via Billora Barcode POS Counter',
    };

    onCompletePosSale(
      newInvoice,
      cart.map((c) => ({ itemId: c.item.id, qty: c.qty }))
    );
    // Rotate next unique bill number for the next customer's Dynamic QR
    previewBillNoRef.current = `POS-${new Date().getFullYear()}-${String(
      Math.floor(1000 + Math.random() * 9000)
    )}`;
    setCart([]);
    setExtraDiscount(0);
    setTenderedAmount('');
    setLastScannedItemId(null);
    setScanFeedback({
      type: 'success',
      message: `Bill ${invNum} completed (${formatINR(newInvoice.grandTotal)}). Stock deducted & dynamic QR bill ready to print.`,
    });
  };

  const numericTendered = Number(tenderedAmount) || 0;
  const changeReturn = Math.max(0, numericTendered - totals.grandTotal);

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* Left 7 Columns: Direct Price Scan & Make Bill Entry + Quick Catalog */}
      <div className="lg:col-span-7 space-y-4">
        {/* DEDICATED MAKE MY BILL: SCAN & ADD PRODUCTS TO BILL */}
        <section
          data-testid="direct-price-entry-card"
          className="bg-white border border-[#E5E7EB] rounded-2xl p-4 sm:p-5 space-y-4 shadow-[0_1px_2px_rgba(17,24,39,0.04)]"
        >
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div data-testid="make-my-bill-header">
              <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#5643E8] bg-[#F3F1FF] px-2.5 py-0.5 rounded-full mb-1.5">
                <Tag className="w-3 h-3" />
                Make My Bill
              </div>
              <h2 className="text-base font-bold text-[#111827] tracking-tight">
                Scan &amp; Add Products Directly to Your Bill
              </h2>
              <p className="text-xs text-[#6B7280] mt-0.5">
                Scan saved product QR/barcodes with your back camera or scanner gun to add them by Product Name — or scan any MRP price tag and enter product name directly.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                data-testid="direct-scan-price-camera-btn"
                onClick={() => setCameraOpen((o) => !o)}
                className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold transition-colors whitespace-nowrap ${
                  cameraOpen
                    ? 'bg-red-600 text-white hover:bg-red-700'
                    : 'bg-[#111827] text-white hover:bg-[#374151]'
                }`}
              >
                <Camera className="w-3.5 h-3.5" />
                {cameraOpen ? 'Close Back Camera' : 'Scan & Add (Back Camera)'}
              </button>
              <button
                type="button"
                disabled={priceScanBusy}
                onClick={() => priceTagFileRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-3 py-2 border border-[#E5E7EB] bg-[#FAFAFB] hover:bg-[#F3F4F6] text-[#111827] rounded-xl text-xs font-semibold transition-colors whitespace-nowrap disabled:opacity-50"
              >
                {priceScanBusy ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <ImageUp className="w-3.5 h-3.5" />
                )}
                Snap MRP Tag
              </button>
              <input
                ref={priceTagFileRef}
                type="file"
                accept="image/*"
                capture="environment"
                data-testid="direct-upload-price-photo-input"
                onChange={(e) => void handlePriceTagPhotoUpload(e)}
                className="hidden"
              />
            </div>
          </div>

          {/* Live Back-Camera Viewfinder: Real-time 1D Barcode + 2D QR + Capture Printed MRP/Price Tag */}
          {cameraOpen && (
            <div className="p-3 bg-[#0F172A] rounded-xl text-white space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-slate-100">
                  {cameraFacing === 'environment'
                    ? 'Back Camera · Auto-Scans Barcodes/QR & Reads MRP Price Tags'
                    : 'Front Camera · Auto-Scans Barcodes/QR & Reads MRP Price Tags'}
                </span>
                <div className="flex items-center gap-1.5">
                  {torchSupported && (
                    <button
                      type="button"
                      onClick={() => void handleTogglePosTorch()}
                      aria-label="Toggle camera flash torch"
                      className={`px-2 py-1 rounded-md text-[11px] font-medium inline-flex items-center gap-1 ${
                        torchOn
                          ? 'bg-amber-400 text-slate-950'
                          : 'bg-slate-800 text-slate-200 hover:bg-slate-700'
                      }`}
                    >
                      <Flashlight className="w-3 h-3" />
                      {torchOn ? 'Flash On' : 'Flash'}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() =>
                      setCameraFacing((prev) => (prev === 'environment' ? 'user' : 'environment'))
                    }
                    aria-label="Switch back or front camera"
                    className="px-2 py-1 rounded-md text-[11px] font-medium bg-slate-800 text-slate-200 hover:bg-slate-700 inline-flex items-center gap-1"
                  >
                    <SwitchCamera className="w-3 h-3" />
                    Flip
                  </button>
                  <button
                    type="button"
                    onClick={() => setCameraOpen(false)}
                    aria-label="Close camera scanner"
                    className="p-1 text-slate-400 hover:text-white"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {cameraError ? (
                <div className="py-4 px-3 bg-slate-900 rounded-lg text-xs text-slate-300 space-y-2.5">
                  <p>{cameraError}</p>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => priceTagFileRef.current?.click()}
                      className="px-3 py-1.5 bg-white text-[#111827] rounded-lg text-xs font-semibold hover:bg-slate-100"
                    >
                      Take / Upload Price Tag Photo
                    </button>
                    {items.slice(0, 2).map((sample) => (
                      <button
                        key={sample.id}
                        type="button"
                        onClick={() => {
                          addItemToCart(sample, true);
                          setCameraOpen(false);
                        }}
                        className="px-2.5 py-1.5 bg-[#5643E8] text-white rounded-lg text-xs font-mono hover:bg-[#4C3CCE]"
                      >
                        Scan: {sample.barcode} ({formatINR(sample.salePrice, false)})
                      </button>
                    ))}
                  </div>
                </div>
              ) : (
                <div className="space-y-2">
                  <div className="relative rounded-lg overflow-hidden bg-black h-52 flex items-center justify-center">
                    <video
                      ref={videoRef}
                      muted
                      playsInline
                      className="w-full h-full object-cover"
                    />
                    <div className="pointer-events-none absolute inset-x-10 inset-y-10 border-2 border-white/75 rounded-xl flex items-center justify-center">
                      <div className="w-full h-0.5 bg-emerald-400 shadow-[0_0_8px_#34D399]" />
                    </div>
                    {cameraLastAdded && (
                      <div className="absolute bottom-2.5 inset-x-3 flex justify-center pointer-events-none">
                        <span className="px-3 py-1 rounded-full bg-emerald-500 text-slate-950 text-xs font-bold shadow-lg">
                          ✓ {cameraLastAdded}
                        </span>
                      </div>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label className="inline-flex items-center gap-1.5 text-[11px] text-slate-200 cursor-pointer font-medium">
                      <input
                        type="checkbox"
                        checked={continuousScan}
                        onChange={(e) => setContinuousScan(e.target.checked)}
                        className="rounded border-slate-600 text-emerald-500"
                      />
                      Continuous Scan (keep camera open to scan multiple products)
                    </label>
                    <button
                      type="button"
                      data-testid="capture-price-tag-btn"
                      disabled={priceScanBusy}
                      onClick={() => void handleCaptureCameraPriceTag()}
                      className="inline-flex items-center gap-1.5 px-3.5 py-1.5 bg-emerald-500 hover:bg-emerald-600 text-slate-950 font-bold text-xs rounded-lg transition-colors disabled:opacity-50"
                    >
                      {priceScanBusy ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Sparkles className="w-3.5 h-3.5" />
                      )}
                      {priceScanBusy ? 'Reading MRP...' : 'Capture & Read Price'}
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Fast Barcode / Price QR / MRP Text Scan Input */}
          <form onSubmit={handleBarcodeSubmit} className="flex flex-wrap sm:flex-nowrap gap-2">
            <div className="relative flex-1 min-w-[200px]">
              <ScanBarcode className="w-4 h-4 text-[#6B7280] absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                ref={scanInputRef}
                type="text"
                data-testid="pos-scan-input"
                value={barcodeInput}
                onChange={(e) => setBarcodeInput(e.target.value)}
                placeholder='Scan barcode, price QR, or type "MRP 249" / "Amul Butter ₹285" + Enter...'
                aria-label="Scan barcode, price QR, or MRP tag"
                autoFocus
                className="w-full pl-10 pr-3 py-2 text-xs sm:text-sm font-mono border border-[#E5E7EB] bg-[#FAFAFB] focus:bg-white rounded-xl focus:outline-none focus:border-[#111827]"
              />
            </div>
            <button
              type="submit"
              data-testid="pos-scan-submit-btn"
              className="px-4 py-2 bg-[#111827] text-white text-xs font-semibold rounded-xl hover:bg-[#374151] transition-colors whitespace-nowrap"
            >
              Scan &amp; Add to Bill
            </button>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={onOpenScannerConnect}
                className={`inline-flex items-center gap-1 px-2.5 py-2 border rounded-xl text-xs font-medium transition-colors whitespace-nowrap ${
                  connectedScanner
                    ? 'border-emerald-300 bg-emerald-50 text-emerald-800'
                    : 'border-[#E5E7EB] text-[#4B5563] hover:bg-[#F7F7F8]'
                }`}
                title="Connect USB / Serial / Bluetooth Barcode Gun"
              >
                <Usb className="w-3.5 h-3.5" />
                <span className="hidden xl:inline">
                  {connectedScanner ? connectedScanner.name.slice(0, 12) : 'Scanner'}
                </span>
              </button>
              <button
                type="button"
                onClick={onOpenPrinterConnect}
                className={`inline-flex items-center gap-1 px-2.5 py-2 border rounded-xl text-xs font-medium transition-colors whitespace-nowrap ${
                  connectedPrinter
                    ? 'border-emerald-300 bg-emerald-50 text-emerald-800'
                    : 'border-[#E5E7EB] text-[#4B5563] hover:bg-[#F7F7F8]'
                }`}
                title="Connect Thermal Printer & Cash Drawer"
              >
                <Printer className="w-3.5 h-3.5" />
                <span className="hidden xl:inline">
                  {connectedPrinter ? connectedPrinter.name.slice(0, 12) : 'Printer'}
                </span>
              </button>
              <button
                type="button"
                onClick={() => setBeepEnabled((b) => !b)}
                aria-label={beepEnabled ? 'Mute scanner beep' : 'Enable scanner beep'}
                className="p-2 border border-[#E5E7EB] rounded-xl text-[#4B5563] hover:text-[#111827] hover:bg-[#F7F7F8]"
              >
                {beepEnabled ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
              </button>
            </div>
          </form>

          {/* Direct Product Name + Scanned Price Entry Form */}
          <form
            onSubmit={handleDirectBillEntrySubmit}
            className="p-3.5 bg-[#F7F7F8] border border-[#EAECEF] rounded-xl space-y-3"
          >
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
              <div className="sm:col-span-5">
                <label
                  htmlFor="direct-bill-product-name"
                  className="block text-[11px] font-semibold text-[#374151] mb-1"
                >
                  Product Name *
                </label>
                <input
                  ref={directNameRef}
                  id="direct-bill-product-name"
                  data-testid="direct-bill-product-name"
                  type="text"
                  value={directName}
                  onChange={(e) => setDirectName(e.target.value)}
                  placeholder="e.g. Amul Butter 500g"
                  className="w-full px-3 py-2 text-xs sm:text-sm bg-white border border-[#E5E7EB] rounded-lg focus:outline-none focus:border-[#111827]"
                />
              </div>

              <div className="sm:col-span-3">
                <label
                  htmlFor="direct-bill-price"
                  className="block text-[11px] font-semibold text-[#374151] mb-1"
                >
                  Price (₹) *
                </label>
                <input
                  ref={directPriceRef}
                  id="direct-bill-price"
                  data-testid="direct-bill-price"
                  type="number"
                  min="0.01"
                  step="0.01"
                  value={directPrice}
                  onChange={(e) => setDirectPrice(e.target.value)}
                  placeholder="Scanned MRP"
                  className="w-full px-3 py-2 text-xs sm:text-sm font-mono font-semibold bg-white border border-[#E5E7EB] rounded-lg focus:outline-none focus:border-[#111827]"
                />
              </div>

              <div className="sm:col-span-2">
                <label
                  htmlFor="direct-bill-qty"
                  className="block text-[11px] font-semibold text-[#374151] mb-1"
                >
                  Qty
                </label>
                <input
                  id="direct-bill-qty"
                  data-testid="direct-bill-qty"
                  type="number"
                  min="1"
                  step="1"
                  value={directQty}
                  onChange={(e) => setDirectQty(e.target.value)}
                  className="w-full px-2.5 py-2 text-xs sm:text-sm font-mono bg-white border border-[#E5E7EB] rounded-lg focus:outline-none focus:border-[#111827]"
                />
              </div>

              <div className="sm:col-span-2">
                <label
                  htmlFor="direct-bill-gst"
                  className="block text-[11px] font-semibold text-[#374151] mb-1"
                >
                  GST %
                </label>
                <select
                  id="direct-bill-gst"
                  value={business.gstVerified ? directGst : 0}
                  onChange={(e) => {
                    if (!business.gstVerified) {
                      onOpenGstVerify();
                      return;
                    }
                    setDirectGst(Number(e.target.value));
                  }}
                  className="w-full px-2 py-2 text-xs bg-white border border-[#E5E7EB] rounded-lg focus:outline-none focus:border-[#111827]"
                >
                  {[0, 5, 12, 18, 28].map((r) => (
                    <option key={r} value={r}>
                      {r}%
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
              <div className="flex flex-wrap items-center gap-3 text-[11px] text-[#6B7280]">
                <label className="inline-flex items-center gap-1.5 cursor-pointer font-medium text-[#374151]">
                  <input
                    type="checkbox"
                    checked={saveToCatalog}
                    onChange={(e) => setSaveToCatalog(e.target.checked)}
                    className="rounded border-[#D1D5DB] text-[#111827]"
                  />
                  Also save to Stock Catalog
                </label>
                {(directQrCode || directBarcode) && (
                  <span className="font-mono text-[11px] bg-white border border-[#E5E7EB] px-2 py-0.5 rounded-md text-[#374151] max-w-[200px] truncate">
                    Linked QR/Code: {directQrCode || directBarcode}
                  </span>
                )}
              </div>

              <button
                type="submit"
                data-testid="direct-bill-add-btn"
                className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#5643E8] hover:bg-[#4C3CCE] text-white text-xs font-semibold rounded-xl transition-colors"
              >
                <Plus className="w-3.5 h-3.5" />
                Add Entry to Bill
                {Number(directPrice) > 0 && (
                  <span className="font-mono ml-0.5">
                    ({formatINR(Number(directPrice) * Math.max(1, Number(directQty) || 1), false)})
                  </span>
                )}
              </button>
            </div>
          </form>

          {(priceScanNote || scanFeedback) && (
            <p
              data-testid="pos-direct-feedback"
              className={`text-xs font-medium px-3 py-2 rounded-lg border ${
                (priceScanNote?.type || scanFeedback?.type) === 'success'
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                  : 'bg-amber-50 border-amber-200 text-amber-900'
              }`}
            >
              {priceScanNote?.text || scanFeedback?.message}
            </p>
          )}

          {/* Unregistered Barcode 1-Click Quick-Add (kept if user prefers inline register) */}
          {unlistedBarcode && !directPrice && (
            <form
              onSubmit={handleQuickRegisterAndAdd}
              className="p-3 bg-[#EFF7FF] border border-[#BCE0FD] rounded-xl space-y-2"
            >
              <div className="flex items-center justify-between">
                <p className="text-xs font-bold text-[#0B3A66]">
                  New Barcode <span className="font-mono">{unlistedBarcode}</span> — Quick Save &amp; Bill
                </p>
                <button
                  type="button"
                  onClick={() => setUnlistedBarcode(null)}
                  className="text-slate-500 hover:text-slate-900"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
                <input
                  type="text"
                  required
                  value={quickName}
                  onChange={(e) => setQuickName(e.target.value)}
                  placeholder="Product Name"
                  className="sm:col-span-2 px-2.5 py-1.5 text-xs border border-slate-300 bg-white rounded-md"
                />
                <input
                  type="number"
                  required
                  min={1}
                  step="0.01"
                  value={quickPrice}
                  onChange={(e) => setQuickPrice(e.target.value)}
                  placeholder="Sale Price (₹)"
                  className="px-2.5 py-1.5 text-xs font-mono border border-slate-300 bg-white rounded-md"
                />
                <button
                  type="submit"
                  className="px-3 py-1.5 bg-[#111827] text-white text-xs font-semibold rounded-md hover:bg-[#374151]"
                >
                  Save &amp; Add
                </button>
              </div>
            </form>
          )}
        </section>

        {/* Fast Tap Product Grid */}
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="flex items-center justify-between gap-3 mb-3">
            <h3 className="text-sm font-bold text-slate-900">Quick Catalog (Tap or Scan)</h3>
            <div className="relative w-56">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={catalogSearch}
                onChange={(e) => setCatalogSearch(e.target.value)}
                placeholder="Filter item, SKU, barcode"
                aria-label="Filter POS catalog"
                className="w-full pl-8 pr-3 py-1.5 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-[#1C92F1]"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 max-h-[450px] overflow-y-auto pr-1">
            {filteredCatalog.length === 0 ? (
              <div className="sm:col-span-2 py-8 px-4 text-center text-xs text-slate-500 border border-dashed border-slate-200 rounded-lg">
                No products in catalog yet. Scan any barcode above to quick-register its name &amp; price right into the bill, or add SKUs in Inventory.
              </div>
            ) : (
              filteredCatalog.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => addItemToCart(item, false)}
                  className="p-3 border border-slate-200 rounded-lg hover:border-[#1C92F1] hover:bg-[#EFF7FF]/40 transition-colors text-left flex items-start justify-between gap-2"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-slate-900 truncate">{item.name}</p>
                    <p className="text-[11px] font-mono text-slate-500 mt-0.5">
                      {item.barcode} · GST {item.gstRate}%
                    </p>
                    <p
                      className={`text-[11px] mt-1 font-medium ${
                        item.stockQty <= item.lowStockAlert ? 'text-amber-700' : 'text-slate-500'
                      }`}
                    >
                      Stock: {item.stockQty} {item.unit}
                    </p>
                  </div>
                  <div className="text-right shrink-0">
                    <p className="text-sm font-mono font-bold tabular-nums text-slate-900">
                      {formatINR(item.salePrice, false)}
                    </p>
                    {item.mrp > item.salePrice && (
                      <p className="text-[11px] font-mono line-through text-slate-400">
                        {formatINR(item.mrp, false)}
                      </p>
                    )}
                  </div>
                </button>
              ))
            )}
          </div>
        </div>
      </div>

      {/* Right 5 Columns: Live POS Bill & Checkout */}
      <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl flex flex-col overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 bg-slate-50/70 flex items-center justify-between">
          <div>
            <h2 className="text-sm font-bold text-slate-900">
              Current Counter Bill · <span className="font-mono text-[#1C92F1]">{previewBillNoRef.current}</span>
            </h2>
            <p className="text-xs text-slate-500">
              {cart.reduce((s, c) => s + c.qty, 0)} items ·{' '}
              {isInterState ? 'IGST' : 'CGST + SGST'}
            </p>
          </div>
          {cart.length > 0 && (
            <button
              type="button"
              onClick={() => setCart([])}
              className="text-xs text-red-600 font-medium hover:underline"
            >
              Clear Bill
            </button>
          )}
        </div>

        {/* Editable Customer Name & Saved Party Selector */}
        <div className="px-5 py-3 border-b border-slate-200 space-y-2">
          <div>
            <label
              htmlFor="pos-customer-name"
              className="block text-xs font-medium text-slate-600 mb-1"
            >
              Customer Name on Bill (Editable)
            </label>
            <input
              id="pos-customer-name"
              data-testid="pos-customer-name-input"
              type="text"
              maxLength={120}
              value={customerNameInput}
              onChange={(e) => setCustomerNameInput(e.target.value)}
              placeholder="Type or edit customer name for this bill"
              className="w-full px-3 py-2 text-sm font-medium text-slate-900 border border-slate-200 rounded-lg bg-white focus:outline-none focus:border-[#5643E8]"
            />
          </div>
          <div>
            <label htmlFor="pos-customer" className="block text-[11px] font-medium text-slate-500 mb-1">
              Or pick saved Khata party
            </label>
            <select
              id="pos-customer"
              value={selectedParty.id}
              onChange={(e) => {
                const nextId = e.target.value;
                setSelectedPartyId(nextId);
                const match = customerParties.find((p) => p.id === nextId);
                if (match) setCustomerNameInput(match.name);
              }}
              className="w-full px-3 py-1.5 text-xs border border-slate-200 rounded-lg bg-slate-50 focus:outline-none focus:border-[#5643E8]"
            >
              {customerParties.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} {p.gstin ? `(${p.gstin})` : ''}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Govt Portal GST Verification Gate / Toggle */}
        <div className="px-5 py-2.5 border-b border-slate-200 bg-slate-50/70">
          {business.gstVerified ? (
            <div className="flex items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-1.5 text-emerald-700 font-semibold min-w-0">
                <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate font-mono">GSTIN Verified: {business.gstin}</span>
              </div>
              <label className="inline-flex items-center gap-1.5 cursor-pointer text-slate-700 font-semibold shrink-0">
                <input
                  type="checkbox"
                  checked={applyGst}
                  onChange={(e) => setApplyGst(e.target.checked)}
                  className="rounded border-slate-300 text-[#1C92F1]"
                />
                Charge GST
              </label>
            </div>
          ) : (
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-1.5 text-amber-800 font-medium">
                <Lock className="w-3.5 h-3.5 shrink-0" />
                <span>GST Locked (0%) until GSTIN is confirmed on Govt Portal</span>
              </div>
              <button
                type="button"
                onClick={onOpenGstVerify}
                className="px-2.5 py-1 bg-[#0B3A66] text-white text-[11px] font-semibold rounded-md hover:bg-[#1C92F1] whitespace-nowrap"
              >
                Verify GSTIN
              </button>
            </div>
          )}
        </div>

        {/* Cart Items with Editable Unit Price, Editable GST % & Line Total */}
        <div
          data-testid="pos-cart-items"
          className="divide-y divide-slate-100 max-h-[280px] overflow-y-auto px-4"
        >
          {cart.length === 0 ? (
            <div className="py-12 text-center text-xs text-slate-500">
              Scan a product QR or barcode — its saved Product Name &amp; price will appear here instantly.
            </div>
          ) : (
            cart.map((entry, idx) => {
              const lineCalc = totals.items[idx];
              const isLatest = lastScannedItemId === entry.item.id;
              return (
                <div
                  key={entry.item.id}
                  data-testid="pos-cart-row"
                  className={`py-3 px-1.5 flex items-center justify-between gap-2 transition-colors ${
                    isLatest ? 'bg-[#EFF7FF]/70 rounded-lg my-1' : ''
                  }`}
                >
                  <div className="min-w-0 flex-1">
                    <p
                      data-testid="pos-cart-item-name"
                      className="text-sm font-semibold text-slate-900 truncate"
                    >
                      {entry.item.name}
                    </p>
                    <div className="flex flex-wrap items-center gap-1.5 mt-0.5 text-[11px] font-mono text-slate-500">
                      <span>₹</span>
                      <input
                        type="number"
                        min={0}
                        step="0.01"
                        aria-label={`Unit price for ${entry.item.name}`}
                        value={entry.unitPrice}
                        onChange={(e) =>
                          updateUnitPrice(entry.item.id, Number(e.target.value) || 0)
                        }
                        className="w-16 px-1.5 py-0.5 text-[11px] font-mono text-slate-900 border border-slate-200 rounded bg-white"
                      />
                      <span>× {entry.qty}</span>
                      {gstAllowed ? (
                        <select
                          aria-label={`GST rate for ${entry.item.name}`}
                          value={entry.gstRate}
                          onChange={(e) => updateItemGst(entry.item.id, Number(e.target.value))}
                          className="px-1 py-0.5 text-[10px] font-mono border border-slate-200 rounded bg-white text-slate-800"
                        >
                          {[0, 5, 12, 18, 28].map((r) => (
                            <option key={r} value={r}>
                              GST {r}%
                            </option>
                          ))}
                        </select>
                      ) : (
                        <span className="text-[10px] text-amber-700">GST 0%</span>
                      )}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      aria-label={`Decrease quantity of ${entry.item.name}`}
                      onClick={() => updateQty(entry.item.id, -1)}
                      className="w-6 h-6 rounded border border-slate-200 flex items-center justify-center text-slate-600 hover:bg-slate-100"
                    >
                      <Minus className="w-3 h-3" />
                    </button>
                    <span className="w-6 text-center font-mono text-xs font-semibold tabular-nums">
                      {entry.qty}
                    </span>
                    <button
                      type="button"
                      aria-label={`Increase quantity of ${entry.item.name}`}
                      onClick={() => updateQty(entry.item.id, 1)}
                      className="w-6 h-6 rounded border border-slate-200 flex items-center justify-center text-slate-600 hover:bg-slate-100"
                    >
                      <Plus className="w-3 h-3" />
                    </button>
                    <span className="w-16 text-right font-mono text-xs font-bold tabular-nums text-slate-900">
                      {formatINR(lineCalc?.lineTotal || entry.unitPrice * entry.qty, false)}
                    </span>
                    <button
                      type="button"
                      aria-label={`Remove ${entry.item.name}`}
                      onClick={() => updateQty(entry.item.id, -entry.qty)}
                      className="p-1 text-slate-400 hover:text-red-600"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Totals & Checkout */}
        <div className="p-5 border-t border-slate-200 bg-slate-50/50 space-y-4">
          <div className="space-y-1.5 text-xs">
            <div className="flex justify-between text-slate-600">
              <span>Taxable Subtotal</span>
              <span className="font-mono tabular-nums">{formatINR(totals.subtotal)}</span>
            </div>
            {isInterState ? (
              <div className="flex justify-between text-slate-600">
                <span>IGST</span>
                <span className="font-mono tabular-nums">{formatINR(totals.igst)}</span>
              </div>
            ) : (
              <div className="flex justify-between text-slate-600">
                <span>CGST + SGST</span>
                <span className="font-mono tabular-nums">
                  {formatINR(totals.cgst)} + {formatINR(totals.sgst)}
                </span>
              </div>
            )}
            <div className="flex items-center justify-between text-slate-600">
              <label htmlFor="pos-extra-discount">Flat Bill Discount (₹)</label>
              <input
                id="pos-extra-discount"
                type="number"
                min={0}
                value={extraDiscount || ''}
                onChange={(e) => setExtraDiscount(Math.max(0, Number(e.target.value) || 0))}
                className="w-24 px-2 py-1 text-right font-mono text-xs border border-slate-200 rounded-md bg-white"
              />
            </div>
            <div className="flex justify-between pt-2 border-t border-slate-200 text-base font-bold text-slate-900">
              <span>Grand Total</span>
              <span className="font-mono tabular-nums" data-testid="pos-grand-total">
                {formatINR(totals.grandTotal)}
              </span>
            </div>
          </div>

          {/* Payment Mode */}
          <div>
            <p className="text-xs font-medium text-slate-600 mb-1.5">Payment Mode</p>
            <div className="grid grid-cols-4 gap-1.5">
              {(['upi', 'cash', 'card', 'credit'] as const).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => setPaymentMode(mode)}
                  className={`py-2 text-xs font-semibold rounded-lg border uppercase transition-colors ${
                    paymentMode === mode
                      ? 'bg-[#0B3A66] text-white border-[#0B3A66]'
                      : 'bg-white text-slate-700 border-slate-200 hover:border-slate-300'
                  }`}
                >
                  {mode}
                </button>
              ))}
            </div>
          </div>

          {/* Live Dynamic Customer QR when UPI selected */}
          {paymentMode === 'upi' && liveDynamicQr && (
            <div
              className="p-3 bg-white border border-[#BCE0FD] rounded-lg flex items-center gap-3.5"
              data-testid="pos-live-dynamic-qr"
            >
              <UpiQrSvg uri={liveDynamicQr.upiUri} size={78} />
              <div className="min-w-0 text-xs">
                <p className="font-bold text-[#0B3A66] flex items-center gap-1">
                  <QrCode className="w-3.5 h-3.5 text-[#1C92F1]" />
                  Live Dynamic Bill QR
                </p>
                <p className="font-mono font-bold text-slate-900 mt-0.5">
                  Exact Pay: {formatINR(liveDynamicQr.amount)}
                </p>
                <p className="text-[11px] font-mono text-slate-500 truncate">
                  {billDesign.shopUpiId}
                </p>
                <p className="text-[10px] font-mono text-slate-400">
                  Unique Ref: {liveDynamicQr.transactionRef}
                </p>
              </div>
            </div>
          )}

          {paymentMode === 'cash' && totals.grandTotal > 0 && (
            <div className="grid grid-cols-2 gap-3 text-xs">
              <div>
                <label htmlFor="pos-tendered" className="block text-slate-600 mb-1">
                  Cash Received (₹)
                </label>
                <input
                  id="pos-tendered"
                  type="number"
                  min={0}
                  value={tenderedAmount}
                  onChange={(e) => setTenderedAmount(e.target.value)}
                  placeholder={String(totals.grandTotal)}
                  className="w-full px-2.5 py-1.5 font-mono border border-slate-200 rounded-lg bg-white"
                />
              </div>
              <div>
                <span className="block text-slate-600 mb-1">Change to Return</span>
                <div className="px-2.5 py-1.5 font-mono font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-lg tabular-nums">
                  {formatINR(changeReturn)}
                </div>
              </div>
            </div>
          )}

          <button
            type="button"
            disabled={cart.length === 0}
            onClick={handleCheckout}
            className="w-full py-3 px-4 bg-[#1C92F1] text-white text-sm font-semibold rounded-lg hover:bg-[#127CD4] disabled:opacity-45 disabled:cursor-not-allowed transition-colors inline-flex items-center justify-center gap-2"
          >
            {cart.length > 0 ? <Printer className="w-4 h-4" /> : <Check className="w-4 h-4" />}
            Complete Bill &amp; Print ({formatINR(totals.grandTotal)})
          </button>
          <p className="text-[11px] text-center text-slate-400 font-mono">
            Shortcuts: F2 Focus Barcode · F4 Complete &amp; Print
          </p>
        </div>
      </div>
    </div>
  );
}

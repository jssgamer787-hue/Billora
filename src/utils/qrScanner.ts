import type { InventoryItem } from '../types/borebill';
import { validateUpiId } from './billing';
import { validateIndianGstin } from './gstVerification';

export type ParsedQrKind = 'upi' | 'product_json' | 'gstin' | 'vcard' | 'barcode_or_sku' | 'text';

export interface ParsedQrPayload {
  kind: ParsedQrKind;
  raw: string;
  /** UPI payment fields */
  upiId?: string;
  payeeName?: string;
  amount?: number;
  note?: string;
  txnRef?: string;
  /** Product / Inventory fields */
  productName?: string;
  sku?: string;
  barcode?: string;
  price?: number;
  purchasePrice?: number;
  qty?: number;
  hsnCode?: string;
  gstRate?: number;
  unit?: string;
  /** Party / Contact / GSTIN fields */
  partyName?: string;
  phone?: string;
  gstin?: string;
  address?: string;
}

/**
 * Pure parser for QR codes scanned by Indian shopkeepers:
 * 1. UPI Payment QR (`upi://pay?pa=...&pn=...&am=...&tn=...`)
 * 2. Structured Product JSON QR (`{"name":"...","price":450,"sku":"..."}`)
 * 3. vCard Contact QR (`BEGIN:VCARD...END:VCARD`)
 * 4. Plain Indian GSTIN QR (`24AABCS1429B1Z5`)
 * 5. Product Barcode / SKU / generic text QR
 */
export function parseScannedQrPayload(rawInput: string): ParsedQrPayload {
  const raw = rawInput.trim();
  if (!raw) {
    return { kind: 'text', raw: '' };
  }

  // 1. UPI Payment URI (PhonePe, GPay, Paytm, BharatPe, BHIM, Dynamic Bill QR)
  if (/^upi:\/\/pay/i.test(raw)) {
    try {
      const normalized = raw.replace(/^upi:\/\/pay/i, 'https://upi.local/pay');
      const url = new URL(normalized);
      const pa = (url.searchParams.get('pa') || '').trim().toLowerCase();
      const pn = (url.searchParams.get('pn') || '').trim();
      const amRaw = url.searchParams.get('am');
      const tn = (url.searchParams.get('tn') || '').trim();
      const tr = (url.searchParams.get('tr') || '').trim();
      const parsedAmount = amRaw ? Number(amRaw) : undefined;

      if (pa && validateUpiId(pa)) {
        return {
          kind: 'upi',
          raw,
          upiId: pa,
          payeeName: pn || pa.split('@')[0],
          amount:
            parsedAmount !== undefined && Number.isFinite(parsedAmount) && parsedAmount > 0
              ? parsedAmount
              : undefined,
          note: tn || undefined,
          txnRef: tr || undefined,
        };
      }
    } catch {
      // Fallback below
    }
  }

  // Plain UPI ID inside a QR
  if (validateUpiId(raw) && !raw.includes(' ')) {
    return {
      kind: 'upi',
      raw,
      upiId: raw.toLowerCase(),
      payeeName: raw.split('@')[0],
    };
  }

  // 2. Structured JSON Product QR (e.g. Billora product tag or supplier QR)
  if (raw.startsWith('{') && raw.endsWith('}')) {
    try {
      const parsed = JSON.parse(raw) as Record<string, unknown>;
      const name = String(parsed.name || parsed.itemName || parsed.product || '').trim();
      const priceNum = Number(parsed.price ?? parsed.salePrice ?? parsed.rate ?? parsed.mrp);
      const purchaseNum = Number(parsed.purchasePrice ?? parsed.cost);
      const qtyNum = Number(parsed.qty ?? parsed.stockQty);
      const gstNum = Number(parsed.gstRate ?? parsed.gst);
      const sku = String(parsed.sku || parsed.code || '').trim();
      const barcode = String(parsed.barcode || parsed.ean || '').trim();
      const hsnCode = String(parsed.hsn || parsed.hsnCode || '').trim();
      const unit = String(parsed.unit || '').trim().toUpperCase();

      if (name || sku || barcode || (Number.isFinite(priceNum) && priceNum > 0)) {
        return {
          kind: 'product_json',
          raw,
          productName: name || sku || barcode,
          sku: sku || undefined,
          barcode: barcode || undefined,
          price: Number.isFinite(priceNum) && priceNum >= 0 ? priceNum : undefined,
          purchasePrice:
            Number.isFinite(purchaseNum) && purchaseNum >= 0 ? purchaseNum : undefined,
          qty: Number.isFinite(qtyNum) && qtyNum > 0 ? qtyNum : 1,
          hsnCode: hsnCode || undefined,
          gstRate: Number.isFinite(gstNum) && gstNum >= 0 ? gstNum : undefined,
          unit: unit || 'PCS',
        };
      }
    } catch {
      // Fall through to other formats
    }
  }

  // 3. vCard Contact QR
  if (/^BEGIN:VCARD/i.test(raw)) {
    const fnMatch = raw.match(/(?:^|\r?\n)FN(?:;[^:]*)?:([^\r\n]+)/i);
    const orgMatch = raw.match(/(?:^|\r?\n)ORG(?:;[^:]*)?:([^\r\n]+)/i);
    const telMatch = raw.match(/(?:^|\r?\n)TEL(?:;[^:]*)?:([^\r\n]+)/i);
    const adrMatch = raw.match(/(?:^|\r?\n)ADR(?:;[^:]*)?:([^\r\n]+)/i);
    const partyName = (fnMatch?.[1] || orgMatch?.[1] || '').trim();
    const phone = (telMatch?.[1] || '').trim();
    const address = (adrMatch?.[1] || '').replace(/;+/g, ', ').replace(/^,\s*|,\s*$/g, '').trim();

    if (partyName || phone) {
      return {
        kind: 'vcard',
        raw,
        partyName: partyName || 'Scanned Contact',
        phone: phone || undefined,
        address: address || undefined,
      };
    }
  }

  // 4. Plain Indian GSTIN QR
  const cleanedUpper = raw.toUpperCase().replace(/\s+/g, '');
  if (cleanedUpper.length === 15 && validateIndianGstin(cleanedUpper).valid) {
    return {
      kind: 'gstin',
      raw,
      gstin: cleanedUpper,
    };
  }

  // 5. Numeric barcode or compact alphanumeric SKU
  if (/^[A-Za-z0-9._-]{3,32}$/.test(raw)) {
    return {
      kind: 'barcode_or_sku',
      raw,
      barcode: /^\d{6,14}$/.test(raw) ? raw : undefined,
      sku: !/^\d{6,14}$/.test(raw) ? raw.toUpperCase() : undefined,
    };
  }

  return { kind: 'text', raw };
}

/**
 * Returns true when a scanned string looks like a raw unique code, numeric barcode,
 * serial number, or URL rather than a human-readable product name.
 * Used to ensure Product Name inputs stay blank so shopkeepers give a real name.
 */
export function isRawUniqueCodeString(value: string): boolean {
  const v = value.trim();
  if (!v) return true;
  if (/^https?:\/\//i.test(v)) return true;
  if (/^\d{5,}$/.test(v)) return true;
  if (/^[A-Za-z0-9._:/-]{4,}$/.test(v) && /\d/.test(v) && !/\s/.test(v)) return true;
  return false;
}

/**
 * Matches a parsed QR payload against the shop's live inventory catalog.
 * Checks exact linked `qrCode` first so scanning the exact same QR while billing
 * always resolves to the shopkeeper's saved Product Name instead of the unique number.
 */
export function matchQrToInventory(
  payload: ParsedQrPayload,
  items: InventoryItem[]
): InventoryItem | null {
  const rawLower = payload.raw.trim().toLowerCase();
  if (rawLower) {
    const exactQrMatch = items.find(
      (item) =>
        (item.qrCode && item.qrCode.trim().toLowerCase() === rawLower) ||
        item.barcode.trim().toLowerCase() === rawLower ||
        item.sku.trim().toLowerCase() === rawLower
    );
    if (exactQrMatch) return exactQrMatch;
  }

  const candidates = [
    payload.barcode,
    payload.sku,
    payload.productName,
    payload.raw,
  ]
    .filter((v): v is string => Boolean(v && v.trim()))
    .map((v) => v.trim().toLowerCase());

  if (candidates.length === 0) return null;

  for (const item of items) {
    const itemQr = (item.qrCode || '').trim().toLowerCase();
    const itemBarcode = item.barcode.trim().toLowerCase();
    const itemSku = item.sku.trim().toLowerCase();
    const itemName = item.name.trim().toLowerCase();
    if (
      candidates.some(
        (c) =>
          (itemQr && c === itemQr) ||
          c === itemBarcode ||
          c === itemSku ||
          c === itemName
      )
    ) {
      return item;
    }
  }
  return null;
}

/**
 * Encodes a shop product into a compact JSON QR payload so shopkeepers can print
 * scannable Product QRs alongside barcodes.
 */
export function buildProductQrPayload(item: {
  name: string;
  sku: string;
  barcode: string;
  salePrice: number;
  hsnCode?: string;
  gstRate?: number;
  unit?: string;
}): string {
  return JSON.stringify({
    name: item.name,
    sku: item.sku,
    barcode: item.barcode,
    price: item.salePrice,
    hsn: item.hsnCode || undefined,
    gst: item.gstRate ?? 0,
    unit: item.unit || 'PCS',
  });
}

import { parseScannedQrPayload } from './qrScanner';

export interface ParsedPriceEntry {
  source: 'product_json' | 'price_barcode' | 'upi_qr' | 'mrp_text' | 'barcode_only' | 'unknown';
  productName?: string;
  price?: number;
  mrp?: number;
  barcode?: string;
  unit?: string;
  gstRate?: number;
  raw: string;
}

/**
 * Pure parser that extracts Price (₹) and Product Name from any scanned counter input:
 * 1. Structured Product JSON QR (`{"name":"Amul Butter 500g","price":285}`)
 * 2. UPI QR containing an amount (`upi://pay?pa=...&pn=...&am=450`)
 * 3. Retail price-embedded EAN-13 barcodes (GS1 prefix 20-29: digits 7-11 encode price in paise)
 * 4. Shelf/MRP sticker text (`MRP Rs. 295`, `₹149.50`, `Tata Salt 1kg Rs 28`, `NAME=Rice;PRICE=540`)
 * 5. Standard 1D product barcode (EAN-13/UPC/Code-128)
 */
export function parsePriceAndProductInput(rawInput: string): ParsedPriceEntry {
  const raw = String(rawInput || '').trim();
  if (!raw) {
    return { source: 'unknown', raw: '' };
  }

  // 1. Check structured Product JSON QR or UPI QR via our QR parser
  const qr = parseScannedQrPayload(raw);
  if (qr.kind === 'product_json') {
    return {
      source: 'product_json',
      productName: qr.productName,
      price: qr.price,
      mrp: qr.price,
      barcode: qr.barcode || qr.sku,
      unit: qr.unit,
      gstRate: qr.gstRate,
      raw,
    };
  }

  if (qr.kind === 'upi' && typeof qr.amount === 'number' && qr.amount > 0) {
    return {
      source: 'upi_qr',
      productName: qr.note || qr.payeeName || undefined,
      price: qr.amount,
      raw,
    };
  }

  // 2. GS1 In-Store Price-Embedded EAN-13 Barcode (prefixes 20..29, 13 digits)
  // Format: PP IIIII PPPPP C -> digits[7..12] is 5-digit price in paise (e.g. 04550 => ₹45.50)
  if (/^2[0-9]\d{11}$/.test(raw)) {
    const paise = Number(raw.slice(7, 12));
    if (Number.isFinite(paise) && paise > 0) {
      return {
        source: 'price_barcode',
        price: Number((paise / 100).toFixed(2)),
        barcode: raw,
        raw,
      };
    }
  }

  // 3. Key-value shelf tag QR (`NAME=Basmati Rice 5kg;PRICE=540` or `price:299`)
  const kvPriceMatch = raw.match(/(?:price|mrp|rate|amt|amount)\s*[:=]\s*(?:₹|rs\.?|inr)?\s*(\d+(?:\.\d{1,2})?)/i);
  if (kvPriceMatch) {
    const price = Number(kvPriceMatch[1]);
    const kvNameMatch = raw.match(/(?:name|item|product|title)\s*[:=]\s*([^;,\n|]+)/i);
    const cleanedName = kvNameMatch
      ? kvNameMatch[1].trim()
      : raw
          .replace(kvPriceMatch[0], '')
          .replace(/[;|]+/g, ' ')
          .replace(/\b(?:incl\.?\s*of\s*all\s*taxes|only|net\s*wt)\b/gi, '')
          .trim();
    if (Number.isFinite(price) && price > 0) {
      return {
        source: 'mrp_text',
        productName: cleanedName && cleanedName.length >= 2 ? cleanedName.slice(0, 80) : undefined,
        price,
        mrp: price,
        raw,
      };
    }
  }

  // 4. Currency-prefixed MRP / Price Tag text (e.g. "Amul Butter 500g ₹285", "MRP Rs. 149/-", "INR 450")
  const currencyMatch = raw.match(/(?:₹|rs\.?|inr|mrp\.?)\s*[:=-]?\s*(\d{1,6}(?:,\d{3})*(?:\.\d{1,2})?)\s*(?:\/-)?/i);
  if (currencyMatch) {
    const price = Number(currencyMatch[1].replace(/,/g, ''));
    if (Number.isFinite(price) && price > 0) {
      const remaining = raw
        .replace(currencyMatch[0], ' ')
        .replace(/\b(?:mrp|incl\.?\s*of\s*all\s*taxes|price|rate|only)\b/gi, ' ')
        .replace(/\s+/g, ' ')
        .trim();
      return {
        source: 'mrp_text',
        productName: remaining.length >= 2 ? remaining.slice(0, 80) : undefined,
        price,
        mrp: price,
        raw,
      };
    }
  }

  // 5. Standard 1D retail barcode (8-14 digits or alphanumeric SKU)
  if (/^[0-9]{6,18}$/.test(raw)) {
    return {
      source: 'barcode_only',
      barcode: raw,
      raw,
    };
  }

  // 6. Plain numeric price (e.g. "249" or "99.50")
  if (/^\d{1,6}(?:\.\d{1,2})?$/.test(raw)) {
    const price = Number(raw);
    if (Number.isFinite(price) && price > 0) {
      return {
        source: 'mrp_text',
        price,
        raw,
      };
    }
  }

  return {
    source: 'unknown',
    raw,
  };
}

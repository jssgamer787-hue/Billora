import type { BillDesignSettings, SyncDeviceType } from '../types/borebill';

export interface LocalDeviceIdentity {
  deviceId: string;
  deviceName: string;
  deviceType: SyncDeviceType;
  platform: string;
  browser: string;
}

const DEVICE_ID_STORAGE_KEY = 'billora_device_id_v1';
const DEVICE_NAME_STORAGE_KEY = 'billora_device_name_v1';

export function detectDeviceMetadataFromUa(
  uaRaw: string,
  screenWidth = 1280
): { deviceType: SyncDeviceType; platform: string; browser: string } {
  const ua = (uaRaw || '').toLowerCase();

  let deviceType: SyncDeviceType = 'desktop';
  if (/ipad|tablet|playbook|silk|(android(?!.*mobile))/i.test(ua)) {
    deviceType = 'tablet';
  } else if (/mobi|iphone|ipod|android.*mobile|windows phone/i.test(ua) || screenWidth <= 640) {
    deviceType = 'mobile';
  }

  let platform = 'Desktop OS';
  if (ua.includes('android')) platform = 'Android';
  else if (ua.includes('iphone') || ua.includes('ipad') || ua.includes('ios')) platform = 'iOS';
  else if (ua.includes('windows')) platform = 'Windows';
  else if (ua.includes('mac os') || ua.includes('macintosh')) platform = 'macOS';
  else if (ua.includes('linux')) platform = 'Linux';

  let browser = 'Web Browser';
  if (ua.includes('edg/')) browser = 'Edge';
  else if (ua.includes('opr/') || ua.includes('opera')) browser = 'Opera';
  else if (ua.includes('firefox/')) browser = 'Firefox';
  else if (ua.includes('chrome/') || ua.includes('crios/')) browser = 'Chrome';
  else if (ua.includes('safari/')) browser = 'Safari';

  return { deviceType, platform, browser };
}

export function sanitizeDeviceId(raw: string): string {
  const cleaned = String(raw || '')
    .replace(/[^a-zA-Z0-9_-]/g, '')
    .slice(0, 64);
  return cleaned.length >= 4 ? cleaned : `dev-${Date.now()}`;
}

export function getOrCreateLocalDeviceIdentity(): LocalDeviceIdentity {
  const ua = typeof navigator !== 'undefined' ? navigator.userAgent : '';
  const width = typeof window !== 'undefined' ? window.innerWidth : 1280;
  const meta = detectDeviceMetadataFromUa(ua, width);

  let deviceId = '';
  let customName = '';
  try {
    deviceId = localStorage.getItem(DEVICE_ID_STORAGE_KEY) || '';
    customName = localStorage.getItem(DEVICE_NAME_STORAGE_KEY) || '';
  } catch {
    // ignore storage access issues
  }

  if (!deviceId || !/^[a-zA-Z0-9_-]{4,64}$/.test(deviceId)) {
    const rand = Math.random().toString(36).slice(2, 10);
    deviceId = sanitizeDeviceId(`dev-${meta.deviceType}-${rand}`);
    try {
      localStorage.setItem(DEVICE_ID_STORAGE_KEY, deviceId);
    } catch {
      // ignore
    }
  }

  const defaultName =
    meta.deviceType === 'mobile'
      ? `Mobile Counter (${meta.platform})`
      : meta.deviceType === 'tablet'
        ? `Tablet POS (${meta.platform})`
        : `Billing PC (${meta.platform})`;

  return {
    deviceId,
    deviceName: (customName.trim() || defaultName).slice(0, 80),
    ...meta,
  };
}

export function saveLocalDeviceName(name: string): string {
  const clean = name.trim().slice(0, 80);
  if (!clean) return '';
  try {
    localStorage.setItem(DEVICE_NAME_STORAGE_KEY, clean);
  } catch {
    // ignore
  }
  return clean;
}

/**
 * Merges cloud snapshot items with local items while avoiding duplicate IDs.
 * When `cloudAuthoritative` is true (live Firestore onSnapshot), cloud state is canonical
 * so deletes performed on another device immediately propagate.
 */
export function mergeSyncedCollections<T extends { id: string }>(
  cloudList: T[],
  localList: T[],
  cloudAuthoritative = false
): T[] {
  if (cloudAuthoritative) {
    return cloudList;
  }
  const seen = new Set(cloudList.map((entry) => entry.id));
  const merged = [...cloudList];
  for (const localEntry of localList) {
    if (!seen.has(localEntry.id)) {
      merged.push(localEntry);
      seen.add(localEntry.id);
    }
  }
  return merged;
}

/**
 * Extracts Firestore-safe bill design settings (excluding large base64 data URLs
 * so documents stay compact and well under the 1MB Firestore limit).
 */
export function extractSyncableBillDesign(design: BillDesignSettings): Omit<
  BillDesignSettings,
  'customLogoDataUrl' | 'customQrImageDataUrl' | 'customBillTemplateDataUrl' | 'customBillLayoutMode'
> {
  return {
    templateStyle: design.templateStyle,
    accentColor: (design.accentColor || '#4C3CCE').slice(0, 24),
    qrMode: design.qrMode,
    showLogo: Boolean(design.showLogo),
    showHsnColumn: Boolean(design.showHsnColumn),
    showGstSummary: Boolean(design.showGstSummary),
    showSignatureBox: Boolean(design.showSignatureBox),
    showShopUpiQr: Boolean(design.showShopUpiQr),
    shopUpiId: (design.shopUpiId || '').slice(0, 80),
    signatoryName: (design.signatoryName || '').slice(0, 80),
    termsText: (design.termsText || '').slice(0, 400),
    defaultPrintFormat: design.defaultPrintFormat,
    thermalPaperWidth: design.thermalPaperWidth,
    autoPrintPos: Boolean(design.autoPrintPos),
  };
}

/**
 * Resolves the customer name printed on an invoice or POS receipt so shopkeepers
 * can freely type or edit any customer name while making a bill.
 */
export function normalizeEditableCustomerName(
  editedCustomerName: string,
  fallbackPartyName: string
): string {
  const trimmed = String(editedCustomerName || '').trim().slice(0, 120);
  if (trimmed.length > 0) return trimmed;
  const fallback = String(fallbackPartyName || '').trim().slice(0, 120);
  return fallback || 'Walk-in Cash Customer';
}

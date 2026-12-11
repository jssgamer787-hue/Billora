export const OFFICIAL_GST_PORTAL_URL = 'https://services.gst.gov.in/services/searchtp';

export const INDIAN_GST_STATE_CODES: Record<string, string> = {
  '01': 'Jammu & Kashmir',
  '02': 'Himachal Pradesh',
  '03': 'Punjab',
  '04': 'Chandigarh',
  '05': 'Uttarakhand',
  '06': 'Haryana',
  '07': 'Delhi',
  '08': 'Rajasthan',
  '09': 'Uttar Pradesh',
  '10': 'Bihar',
  '11': 'Sikkim',
  '12': 'Arunachal Pradesh',
  '13': 'Nagaland',
  '14': 'Manipur',
  '15': 'Mizoram',
  '16': 'Tripura',
  '17': 'Meghalaya',
  '18': 'Assam',
  '19': 'West Bengal',
  '20': 'Jharkhand',
  '21': 'Odisha',
  '22': 'Chhattisgarh',
  '23': 'Madhya Pradesh',
  '24': 'Gujarat',
  '26': 'Dadra & Nagar Haveli and Daman & Diu',
  '27': 'Maharashtra',
  '28': 'Andhra Pradesh (Old)',
  '29': 'Karnataka',
  '30': 'Goa',
  '31': 'Lakshadweep',
  '32': 'Kerala',
  '33': 'Tamil Nadu',
  '34': 'Puducherry',
  '35': 'Andaman & Nicobar Islands',
  '36': 'Telangana',
  '37': 'Andhra Pradesh',
  '38': 'Ladakh',
  '97': 'Other Territory',
};

const PAN_ENTITY_TYPES: Record<string, string> = {
  P: 'Proprietorship / Individual',
  C: 'Private / Public Limited Company',
  F: 'Partnership Firm / LLP',
  H: 'Hindu Undivided Family (HUF)',
  A: 'Association of Persons (AOP)',
  B: 'Body of Individuals (BOI)',
  T: 'Trust',
  G: 'Government Entity',
  L: 'Local Authority',
  J: 'Artificial Juridical Person',
};

const GST_ALPHABET = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ';

/**
 * Computes the official Indian GSTN Mod-36 Luhn check character (15th character)
 * from the first 14 alphanumeric characters of a GSTIN.
 */
export function computeGstinCheckDigit(first14: string): string {
  const upper = first14.toUpperCase();
  if (upper.length !== 14) return '';

  let sum = 0;
  for (let i = 0; i < 14; i++) {
    const codePoint = GST_ALPHABET.indexOf(upper[i]);
    if (codePoint < 0) return '';
    const factor = i % 2 === 0 ? 1 : 2;
    const product = codePoint * factor;
    sum += Math.floor(product / 36) + (product % 36);
  }
  const checkCodePoint = (36 - (sum % 36)) % 36;
  return GST_ALPHABET[checkCodePoint];
}

export interface GstinValidationResult {
  valid: boolean;
  normalized: string;
  error?: string;
  stateCode?: string;
  stateName?: string;
  stateLabel?: string;
  panNumber?: string;
  entityType?: string;
  checksumValid: boolean;
}

/**
 * Validates an Indian 15-character GSTIN strictly against:
 * 1. Format regex (2 digits + 10-char PAN + 1 entity code + 'Z' + 1 check char)
 * 2. Official CBIC/GSTN State/UT Code table
 * 3. Official GSTN Mod-36 checksum digit
 */
export function validateIndianGstin(raw: string): GstinValidationResult {
  const normalized = String(raw || '').trim().toUpperCase();
  if (normalized.length !== 15) {
    return {
      valid: false,
      normalized,
      checksumValid: false,
      error: 'GSTIN must be exactly 15 characters (e.g. 27AABCS1429B1Z5).',
    };
  }

  const gstRegex = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;
  if (!gstRegex.test(normalized)) {
    return {
      valid: false,
      normalized,
      checksumValid: false,
      error: 'Invalid GSTIN format. Expected 2-digit State Code + 10-char PAN + Entity + Z + Checksum.',
    };
  }

  const stateCode = normalized.slice(0, 2);
  const stateName = INDIAN_GST_STATE_CODES[stateCode];
  if (!stateName) {
    return {
      valid: false,
      normalized,
      checksumValid: false,
      error: `Invalid Indian GST State Code "${stateCode}". Check the first 2 digits of your GSTIN.`,
    };
  }

  const expectedCheck = computeGstinCheckDigit(normalized.slice(0, 14));
  const actualCheck = normalized[14];
  if (expectedCheck !== actualCheck) {
    return {
      valid: false,
      normalized,
      stateCode,
      stateName,
      checksumValid: false,
      error: `GSTIN checksum mismatch (15th character "${actualCheck}" is invalid per GSTN Mod-36 algorithm; expected "${expectedCheck}").`,
    };
  }

  const panNumber = normalized.slice(2, 12);
  const entityChar = panNumber[3];
  const entityType = PAN_ENTITY_TYPES[entityChar] || 'Registered GST Taxpayer';

  return {
    valid: true,
    normalized,
    stateCode,
    stateName,
    stateLabel: `${stateName} (${stateCode})`,
    panNumber,
    entityType,
    checksumValid: true,
  };
}

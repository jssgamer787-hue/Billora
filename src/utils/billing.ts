import type {
  AppRoute,
  AutopayPayment,
  BillingCycle,
  BusinessProfile,
  InventoryItem,
  Invoice,
  InvoiceLineItem,
  PaidPlanId,
  PlanDefinition,
  PlanId,
} from '../types/borebill';

export const MERCHANT_UPI_ID = '9265964077@junio' as const;
export const MERCHANT_PAYEE_NAME = 'Billora Billing Software';
export const YEARLY_DISCOUNT_RATE = 0.2;
export const ADMIN_EMAIL = 'shuklajaimin2@gmail.com';

export const BOREBILL_PLANS: Record<PaidPlanId, PlanDefinition> = {
  starter: {
    id: 'starter',
    name: 'Starter',
    tierLabel: 'Silver Edition',
    audience: 'For solo shopkeepers, kirana counters & freelancers',
    monthlyPrice: 150,
    limits: {
      businesses: '1 Business',
      users: '1 Owner Login',
      devices: 'Web + 1 Mobile App',
      barcodeMode: 'Mobile Camera Scanner',
      gstReports: 'Sales & Stock Summary',
      support: 'Email & In-App Help',
    },
    features: [
      'Unlimited GST & Non-GST Invoices',
      'Mobile Camera Barcode Billing',
      'Party Khata & WhatsApp Payment Reminders',
      'Thermal 2" / 3" & A4 Invoice Printing',
      'Cloud Sync & Auto Backup',
    ],
  },
  growth: {
    id: 'growth',
    name: 'Growth',
    tierLabel: 'Gold Edition',
    audience: 'For retail stores, supermarkets, pharmacies & distributors',
    monthlyPrice: 300,
    popular: true,
    limits: {
      businesses: '2 Businesses',
      users: '3 Staff Accounts',
      devices: 'Web + Desktop Offline + Mobile',
      barcodeMode: 'USB / Bluetooth Gun + Label Printer',
      gstReports: 'GSTR-1, GSTR-2 & GSTR-3B Ready',
      support: 'Priority Phone & WhatsApp',
    },
    features: [
      'Everything in Starter',
      'High-Speed USB & Bluetooth Barcode Gun POS',
      'EAN-13 / Code128 Barcode Generator & A4/Thermal Labels',
      'Full GSTR-1 / GSTR-3B JSON & CSV CA Export',
      'Desktop Offline Sync + Staff Role Permissions',
    ],
  },
  enterprise: {
    id: 'enterprise',
    name: 'Enterprise',
    tierLabel: 'Platinum Edition',
    audience: 'For multi-godown wholesalers, chains & high-volume counters',
    monthlyPrice: 450,
    limits: {
      businesses: 'Unlimited Businesses',
      users: 'Unlimited Staff & Roles',
      devices: 'Unlimited Counters + API',
      barcodeMode: 'Multi-Counter POS + Bulk Label Batches',
      gstReports: 'E-Invoicing (IRN/QR) + E-Way + Tally',
      support: 'Dedicated Account Manager',
    },
    features: [
      'Everything in Growth',
      'Multi-Godown Stock Transfers & Batch/Expiry Control',
      'Direct E-Invoice (IRN) & E-Way Bill Generation',
      'Tally XML Export & Online Storefront Catalog',
      'Dedicated Onboarding & Priority Settlement Desk',
    ],
  },
};

export interface CalculatedPlanPricing {
  planId: PaidPlanId;
  billingCycle: BillingCycle;
  monthlyListPrice: number;
  effectiveMonthlyPrice: number;
  payableAmount: number;
  annualWithoutDiscount: number;
  savingsAmount: number;
  discountPct: number;
}

export function calculatePlanPrice(
  planId: PaidPlanId,
  billingCycle: BillingCycle
): CalculatedPlanPricing {
  const plan = BOREBILL_PLANS[planId];
  const monthlyListPrice = plan.monthlyPrice;
  const annualWithoutDiscount = monthlyListPrice * 12;

  if (billingCycle === 'monthly') {
    return {
      planId,
      billingCycle,
      monthlyListPrice,
      effectiveMonthlyPrice: monthlyListPrice,
      payableAmount: monthlyListPrice,
      annualWithoutDiscount,
      savingsAmount: 0,
      discountPct: 0,
    };
  }

  const payableAmount = Math.round(annualWithoutDiscount * (1 - YEARLY_DISCOUNT_RATE));
  const savingsAmount = annualWithoutDiscount - payableAmount;
  const effectiveMonthlyPrice = Math.round(payableAmount / 12);

  return {
    planId,
    billingCycle,
    monthlyListPrice,
    effectiveMonthlyPrice,
    payableAmount,
    annualWithoutDiscount,
    savingsAmount,
    discountPct: 20,
  };
}

export function buildUpiAutopayUri(params: {
  planId: PaidPlanId;
  billingCycle: BillingCycle;
  mandateId: string;
}): { upiUri: string; amount: number; note: string } {
  const pricing = calculatePlanPrice(params.planId, params.billingCycle);
  const planTitle = BOREBILL_PLANS[params.planId].name;
  const note = `Billora ${planTitle} ${params.billingCycle === 'yearly' ? 'Yearly Autopay' : 'Monthly Autopay'} (${params.mandateId})`;
  const query = new URLSearchParams({
    pa: MERCHANT_UPI_ID,
    pn: MERCHANT_PAYEE_NAME,
    am: String(pricing.payableAmount),
    cu: 'INR',
    tn: note,
    tr: params.mandateId,
  });
  return {
    upiUri: `upi://pay?${query.toString()}`,
    amount: pricing.payableAmount,
    note,
  };
}

/**
 * Generates a unique Dynamic UPI Payment QR URI for each individual customer bill,
 * locking the exact invoice amount, invoice number, and unique transaction reference (tr).
 */
export function buildDynamicBillUpiUri(params: {
  shopUpiId: string;
  shopName: string;
  invoiceNumber: string;
  amount: number;
}): { upiUri: string; amount: number; transactionRef: string; note: string } {
  const safeUpi = params.shopUpiId.trim();
  const safeAmount = Math.max(0, Math.round((Number(params.amount) || 0) * 100) / 100);
  const sanitizedRef = `BLR-${params.invoiceNumber.replace(/[^a-zA-Z0-9]/g, '').toUpperCase()}`;
  const note = `Bill ${params.invoiceNumber} - ${params.shopName.slice(0, 32)}`;
  const query = new URLSearchParams({
    pa: safeUpi,
    pn: params.shopName.trim() || 'Billora Merchant',
    am: safeAmount.toFixed(2),
    cu: 'INR',
    tn: note,
    tr: sanitizedRef,
  });
  return {
    upiUri: `upi://pay?${query.toString()}`,
    amount: safeAmount,
    transactionRef: sanitizedRef,
    note,
  };
}

/**
 * Builds a direct WhatsApp (wa.me) share URL pre-filled with the formatted bill,
 * itemized prices, GST breakup, and unique Dynamic UPI payment details.
 */
export function buildWhatsAppBillUrl(params: {
  invoice: Invoice;
  businessName: string;
  businessGstin?: string;
  businessPhone?: string;
  shopUpiId?: string;
  customerPhone?: string;
}): { url: string; message: string } {
  const { invoice, businessName, businessGstin, businessPhone, shopUpiId, customerPhone } = params;
  const itemLines = invoice.items
    .map(
      (line, idx) =>
        `${idx + 1}. ${line.name} — ${line.qty} ${line.unit} x ₹${line.rate.toFixed(2)} = ₹${line.lineTotal.toFixed(2)}`
    )
    .join('\n');

  const payable = invoice.balanceDue > 0 ? invoice.balanceDue : invoice.grandTotal;
  const upiBlock =
    shopUpiId && shopUpiId.trim()
      ? `\nUPI Pay ID: ${shopUpiId.trim()}\nPay Exact Amount: ₹${payable.toFixed(2)} (Ref: BLR-${invoice.invoiceNumber.replace(/[^a-zA-Z0-9]/g, '').toUpperCase()})`
      : '';

  const message = [
    `*${businessName}*`,
    businessGstin ? `GSTIN: ${businessGstin}` : '',
    businessPhone ? `Ph: ${businessPhone}` : '',
    '------------------------',
    `Bill No: *${invoice.invoiceNumber}*`,
    `Date: ${invoice.date}`,
    `Customer: ${invoice.partyName}`,
    '------------------------',
    itemLines,
    '------------------------',
    `Taxable: ₹${invoice.subtotal.toFixed(2)}`,
    invoice.isInterState
      ? `IGST: ₹${invoice.igst.toFixed(2)}`
      : `CGST: ₹${invoice.cgst.toFixed(2)} | SGST: ₹${invoice.sgst.toFixed(2)}`,
    `*Grand Total: ₹${invoice.grandTotal.toFixed(2)}*`,
    `Status: ${invoice.status.toUpperCase()} (${invoice.paymentMode.toUpperCase()})`,
    upiBlock,
    '\nThank you for shopping with us! — Billed via Billora',
  ]
    .filter(Boolean)
    .join('\n');

  const digits = (customerPhone || '').replace(/\D/g, '');
  const normalizedPhone =
    digits.length === 10 ? `91${digits}` : digits.length >= 11 ? digits : '';
  const base = normalizedPhone ? `https://wa.me/${normalizedPhone}` : 'https://wa.me/';
  return {
    url: `${base}?text=${encodeURIComponent(message)}`,
    message,
  };
}

export function validateUtrNumber(utr: string): boolean {
  const cleaned = utr.trim();
  return /^[a-zA-Z0-9]{10,24}$/.test(cleaned);
}

export function validateUpiId(upiId: string): boolean {
  const cleaned = upiId.trim();
  return /^[a-zA-Z0-9._-]{2,}@[a-zA-Z0-9]{2,}$/.test(cleaned);
}

export function generateMandateId(planId: PaidPlanId): string {
  const code = planId.slice(0, 3).toUpperCase();
  const suffix = Math.floor(100000 + Math.random() * 900000);
  return `BLR-AUTO-${code}-${suffix}`;
}

export function computeNextDebitDate(cycle: BillingCycle, fromDate: Date = new Date()): string {
  const next = new Date(fromDate.getTime());
  if (cycle === 'yearly') {
    next.setFullYear(next.getFullYear() + 1);
  } else {
    next.setMonth(next.getMonth() + 1);
  }
  return next.toISOString().slice(0, 10);
}

export function planRank(plan: PlanId): number {
  switch (plan) {
    case 'trial':
      return 0;
    case 'starter':
      return 1;
    case 'growth':
      return 2;
    case 'enterprise':
      return 3;
  }
}

export function hasPlanAccess(currentPlan: PlanId, requiredPlan: PlanId): boolean {
  return planRank(currentPlan) >= planRank(requiredPlan);
}

/**
 * Enforces strict admin-confirmed paid-plan activation AND admin non-payment suspension lock.
 * Payment submitted with status 'pending' stays locked until Admin confirms payment ('active').
 */
export function isSubscriptionAccessAllowed(
  business: Pick<BusinessProfile, 'activePlan' | 'autopayStatus' | 'accessSuspended'>
): boolean {
  return (
    business.activePlan !== 'trial' &&
    business.autopayStatus === 'active' &&
    !business.accessSuspended
  );
}

/**
 * Returns true when the shopkeeper has submitted UPI payment/UTR and is waiting
 * for Billora Admin to confirm the payment before unlocking account setup.
 */
export function isPaymentPendingConfirmation(
  business: Pick<BusinessProfile, 'activePlan' | 'autopayStatus' | 'accessSuspended'>
): boolean {
  return (
    business.activePlan !== 'trial' &&
    business.autopayStatus === 'pending' &&
    !business.accessSuspended
  );
}

/**
 * Returns true after Admin confirms payment while the shopkeeper still needs to
 * complete their Account & Raw Bill Setup (logo / raw bill, address, contact details & QR).
 */
export function needsAccountSetup(
  business: Pick<
    BusinessProfile,
    'activePlan' | 'autopayStatus' | 'accessSuspended' | 'accountSetupCompleted'
  >
): boolean {
  return isSubscriptionAccessAllowed(business) && !business.accountSetupCompleted;
}

/**
 * Checks whether a subscription's nextDebitDate is due on or before the reference date.
 */
export function isBillingDue(
  nextDebitDate: string | undefined,
  referenceDate: Date = new Date()
): boolean {
  if (!nextDebitDate || !/^\d{4}-\d{2}-\d{2}$/.test(nextDebitDate.trim())) {
    return false;
  }
  const todayIso = referenceDate.toISOString().slice(0, 10);
  return nextDebitDate.trim() <= todayIso;
}

/**
 * Builds a recurring monthly/yearly UPI Autopay deduction record routed to 9265964077@junio.
 */
export function createRecurringDeductionPayment(
  business: BusinessProfile,
  referenceDate: Date = new Date()
): AutopayPayment {
  const paidPlan: PaidPlanId =
    business.activePlan === 'trial' ? 'starter' : business.activePlan;
  const pricing = calculatePlanPrice(paidPlan, business.billingCycle);
  const todayIso = referenceDate.toISOString().slice(0, 10);
  const nextDebitDate = computeNextDebitDate(business.billingCycle, referenceDate);
  const monthLabel = referenceDate.toLocaleDateString('en-IN', {
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  });
  const suffix = String(Math.floor(100000 + Math.random() * 900000));
  const utrNumber = `AUTODEBIT${todayIso.replace(/-/g, '')}${suffix.slice(0, 4)}`;

  return {
    id: `pay-auto-${Date.now()}-${suffix.slice(0, 3)}`,
    ownerId: business.ownerId,
    businessName: business.businessName,
    customerEmail: business.email || 'billing@billora.in',
    planId: paidPlan,
    billingCycle: business.billingCycle,
    amount: pricing.payableAmount,
    merchantUpiId: MERCHANT_UPI_ID,
    payerUpiId: business.payerUpiId || `${business.ownerId.slice(0, 12)}@upi`,
    utrNumber,
    mandateId: generateMandateId(paidPlan),
    status: 'verified',
    nextDebitDate,
    isRecurringAutoDebit: true,
    billingPeriodLabel:
      business.billingCycle === 'monthly'
        ? `${monthLabel} Monthly Auto-Debit`
        : `${monthLabel} Yearly Auto-Debit`,
    adminNote: `Auto-deducted ${business.billingCycle} bill (${formatINR(pricing.payableAmount, false)}) to ${MERCHANT_UPI_ID}`,
    createdAt: todayIso,
  };
}

/**
 * Evaluates whether a customer's monthly/yearly bill is due and automatically deducts it
 * via UPI Autopay (or marks the account overdue if autopay is paused/disabled).
 */
export function processDueMonthlyDeduction(
  business: BusinessProfile,
  referenceDate: Date = new Date()
): {
  deducted: boolean;
  overdue: boolean;
  updatedBusiness: BusinessProfile;
  payment?: AutopayPayment;
} {
  if (business.activePlan === 'trial' || business.accessSuspended) {
    return { deducted: false, overdue: Boolean(business.billingOverdue), updatedBusiness: business };
  }

  if (!isBillingDue(business.nextDebitDate, referenceDate)) {
    return { deducted: false, overdue: Boolean(business.billingOverdue), updatedBusiness: business };
  }

  if (business.autopayStatus === 'active' && business.autoDebitEnabled !== false) {
    const payment = createRecurringDeductionPayment(business, referenceDate);
    return {
      deducted: true,
      overdue: false,
      payment,
      updatedBusiness: {
        ...business,
        lastBillingDate: payment.createdAt,
        nextDebitDate: payment.nextDebitDate,
        billingOverdue: false,
        autoDebitEnabled: true,
      },
    };
  }

  return {
    deducted: false,
    overdue: true,
    updatedBusiness: {
      ...business,
      billingOverdue: true,
    },
  };
}

export interface LineInput {
  itemId: string;
  name: string;
  barcode: string;
  hsnCode: string;
  qty: number;
  unit: string;
  rate: number;
  discountPct?: number;
  gstRate: number;
}

export interface InvoiceCalculationResult {
  items: InvoiceLineItem[];
  subtotal: number;
  totalTax: number;
  cgst: number;
  sgst: number;
  igst: number;
  discount: number;
  roundOff: number;
  grandTotal: number;
}

function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

export function calculateInvoiceTotals(
  rawItems: LineInput[],
  isInterState: boolean,
  extraDiscount: number = 0
): InvoiceCalculationResult {
  let subtotal = 0;
  let totalTax = 0;
  let totalItemDiscount = 0;

  const items: InvoiceLineItem[] = rawItems.map((line) => {
    const qty = Math.max(0, Number(line.qty) || 0);
    const rate = Math.max(0, Number(line.rate) || 0);
    const discountPct = Math.min(100, Math.max(0, Number(line.discountPct) || 0));
    const gstRate = Math.min(28, Math.max(0, Number(line.gstRate) || 0));

    const gross = qty * rate;
    const itemDisc = gross * (discountPct / 100);
    const taxableValue = round2(gross - itemDisc);
    const taxAmount = round2(taxableValue * (gstRate / 100));
    const lineTotal = round2(taxableValue + taxAmount);

    subtotal += taxableValue;
    totalTax += taxAmount;
    totalItemDiscount += itemDisc;

    return {
      itemId: line.itemId,
      name: line.name,
      barcode: line.barcode,
      hsnCode: line.hsnCode,
      qty,
      unit: line.unit,
      rate,
      discountPct,
      gstRate,
      taxableValue,
      taxAmount,
      lineTotal,
    };
  });

  subtotal = round2(subtotal);
  totalTax = round2(totalTax);
  const safeExtraDiscount = Math.max(0, Math.min(subtotal + totalTax, Number(extraDiscount) || 0));
  const discount = round2(totalItemDiscount + safeExtraDiscount);

  const cgst = isInterState ? 0 : round2(totalTax / 2);
  const sgst = isInterState ? 0 : round2(totalTax - cgst);
  const igst = isInterState ? totalTax : 0;

  const rawTotal = subtotal + totalTax - safeExtraDiscount;
  const grandTotal = Math.max(0, Math.round(rawTotal));
  const roundOff = round2(grandTotal - rawTotal);

  return {
    items,
    subtotal,
    totalTax,
    cgst,
    sgst,
    igst,
    discount,
    roundOff,
    grandTotal,
  };
}

/**
 * Generates a valid 13-digit EAN-13 barcode (India prefix 890) with modulo-10 check digit.
 */
export function generateEan13Barcode(seedDigits?: string): string {
  let base12: string;
  if (seedDigits && /^\d{12}$/.test(seedDigits)) {
    base12 = seedDigits;
  } else {
    const random9 = String(Math.floor(100000000 + Math.random() * 900000000));
    base12 = `890${random9}`;
  }
  let sum = 0;
  for (let i = 0; i < 12; i++) {
    const digit = Number(base12[i]);
    sum += i % 2 === 0 ? digit : digit * 3;
  }
  const checkDigit = (10 - (sum % 10)) % 10;
  return `${base12}${checkDigit}`;
}

export function verifyEan13Checksum(barcode: string): boolean {
  if (!/^\d{13}$/.test(barcode)) return false;
  let sum = 0;
  for (let i = 0; i < 12; i++) {
    const digit = Number(barcode[i]);
    sum += i % 2 === 0 ? digit : digit * 3;
  }
  const expected = (10 - (sum % 10)) % 10;
  return expected === Number(barcode[12]);
}

export function findItemByBarcode(
  items: InventoryItem[],
  rawCode: string
): InventoryItem | undefined {
  const normalized = rawCode.trim().toLowerCase();
  if (!normalized) return undefined;
  return items.find(
    (item) =>
      (item.qrCode && item.qrCode.trim().toLowerCase() === normalized) ||
      item.barcode.trim().toLowerCase() === normalized ||
      item.sku.trim().toLowerCase() === normalized
  );
}

export function deductStockForLines(
  items: InventoryItem[],
  soldLines: Pick<InvoiceLineItem, 'itemId' | 'qty'>[]
): InventoryItem[] {
  const qtyByItem = new Map<string, number>();
  for (const line of soldLines) {
    qtyByItem.set(line.itemId, (qtyByItem.get(line.itemId) || 0) + line.qty);
  }
  return items.map((item) => {
    const sold = qtyByItem.get(item.id);
    if (!sold) return item;
    return {
      ...item,
      stockQty: Math.max(0, round2(item.stockQty - sold)),
    };
  });
}

export interface Gstr1Summary {
  b2bCount: number;
  b2bTaxable: number;
  b2bTax: number;
  b2cCount: number;
  b2cTaxable: number;
  b2cTax: number;
  totalTaxable: number;
  totalCgst: number;
  totalSgst: number;
  totalIgst: number;
  totalInvoiceValue: number;
}

export function buildGstr1Summary(invoices: Invoice[]): Gstr1Summary {
  const taxableInvoices = invoices.filter(
    (inv) => inv.invoiceType === 'tax_invoice' || inv.invoiceType === 'pos_receipt'
  );
  let b2bCount = 0;
  let b2bTaxable = 0;
  let b2bTax = 0;
  let b2cCount = 0;
  let b2cTaxable = 0;
  let b2cTax = 0;
  let totalCgst = 0;
  let totalSgst = 0;
  let totalIgst = 0;
  let totalInvoiceValue = 0;

  for (const inv of taxableInvoices) {
    const isB2B = Boolean(inv.partyGstin && inv.partyGstin.trim().length >= 15);
    if (isB2B) {
      b2bCount += 1;
      b2bTaxable += inv.subtotal;
      b2bTax += inv.totalTax;
    } else {
      b2cCount += 1;
      b2cTaxable += inv.subtotal;
      b2cTax += inv.totalTax;
    }
    totalCgst += inv.cgst;
    totalSgst += inv.sgst;
    totalIgst += inv.igst;
    totalInvoiceValue += inv.grandTotal;
  }

  return {
    b2bCount,
    b2bTaxable: round2(b2bTaxable),
    b2bTax: round2(b2bTax),
    b2cCount,
    b2cTaxable: round2(b2cTaxable),
    b2cTax: round2(b2cTax),
    totalTaxable: round2(b2bTaxable + b2cTaxable),
    totalCgst: round2(totalCgst),
    totalSgst: round2(totalSgst),
    totalIgst: round2(totalIgst),
    totalInvoiceValue: round2(totalInvoiceValue),
  };
}

export function formatINR(amount: number, showDecimals: boolean = true): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  const formatted = new Intl.NumberFormat('en-IN', {
    minimumFractionDigits: showDecimals ? 2 : 0,
    maximumFractionDigits: showDecimals ? 2 : 0,
  }).format(Math.abs(safe));
  return `${safe < 0 ? '-' : ''}₹${formatted}`;
}

export function toCsv(headers: string[], rows: (string | number)[][]): string {
  const escape = (val: string | number) => {
    const str = String(val ?? '');
    if (/[",\n]/.test(str)) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };
  return [headers.map(escape).join(','), ...rows.map((r) => r.map(escape).join(','))].join('\n');
}

export const DOMAIN_ROUTE_MAP: Record<string, AppRoute> = {
  '/': 'dashboard',
  '/dashboard': 'dashboard',
  '/pos': 'pos',
  '/barcode-pos': 'pos',
  '/invoices': 'invoices',
  '/billing': 'invoices',
  '/inventory': 'inventory',
  '/items': 'inventory',
  '/parties': 'parties',
  '/khata': 'parties',
  '/reports': 'reports',
  '/gst-reports': 'reports',
  '/bill-designer': 'bill-designer',
  '/shop-settings': 'bill-designer',
  '/billora-ai': 'billora-ai',
  '/ai-summary': 'billora-ai',
  '/ecosystem': 'ecosystem',
  '/software': 'ecosystem',
  '/pricing': 'pricing',
  '/plans': 'pricing',
  '/contact': 'contact',
  '/contact-us': 'contact',
  '/support': 'contact',
  '/terms': 'terms',
  '/terms-and-conditions': 'terms',
  '/privacy': 'privacy',
  '/privacy-policy': 'privacy',
  '/refund-policy': 'refund-policy',
  '/refund': 'refund-policy',
  '/cookies': 'cookies',
  '/cookie-policy': 'cookies',
  '/sitemap': 'sitemap',
  '/site-map': 'sitemap',
  '/admin': 'admin',
  '/billora-admin': 'admin',
  '/borebill-admin': 'admin',
};

export function resolveRoute(pathname: string): AppRoute {
  const cleaned = (pathname || '/').split('?')[0].replace(/\/+$/, '') || '/';
  return DOMAIN_ROUTE_MAP[cleaned.toLowerCase()] ?? 'not_found';
}

export function routeToPath(route: AppRoute): string {
  switch (route) {
    case 'dashboard':
      return '/';
    case 'pos':
      return '/pos';
    case 'invoices':
      return '/invoices';
    case 'inventory':
      return '/inventory';
    case 'parties':
      return '/parties';
    case 'reports':
      return '/reports';
    case 'bill-designer':
      return '/bill-designer';
    case 'billora-ai':
      return '/billora-ai';
    case 'ecosystem':
      return '/ecosystem';
    case 'pricing':
      return '/pricing';
    case 'contact':
      return '/contact';
    case 'terms':
      return '/terms';
    case 'privacy':
      return '/privacy';
    case 'refund-policy':
      return '/refund-policy';
    case 'cookies':
      return '/cookies';
    case 'sitemap':
      return '/sitemap';
    case 'admin':
      return '/admin';
    case 'not_found':
      return '/404';
  }
}

export interface RevenuePoint {
  key: string;
  label: string;
  revenue: number;
  tax: number;
  count: number;
}

export function buildDailyRevenueSeries(
  invoices: Invoice[],
  days: number = 14,
  referenceDateIso?: string
): RevenuePoint[] {
  const ref = referenceDateIso ? new Date(`${referenceDateIso}T00:00:00Z`) : new Date();
  const points: RevenuePoint[] = [];
  const map = new Map<string, RevenuePoint>();

  for (let i = days - 1; i >= 0; i--) {
    const d = new Date(ref.getTime());
    d.setUTCDate(d.getUTCDate() - i);
    const key = d.toISOString().slice(0, 10);
    const label = d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', timeZone: 'UTC' });
    const pt: RevenuePoint = { key, label, revenue: 0, tax: 0, count: 0 };
    points.push(pt);
    map.set(key, pt);
  }

  for (const inv of invoices) {
    if (inv.invoiceType !== 'tax_invoice' && inv.invoiceType !== 'pos_receipt') continue;
    const target = map.get(inv.date.slice(0, 10));
    if (target) {
      target.revenue = round2(target.revenue + inv.grandTotal);
      target.tax = round2(target.tax + inv.totalTax);
      target.count += 1;
    }
  }
  return points;
}

export function buildMonthlyRevenueSeries(
  invoices: Invoice[],
  months: number = 6,
  referenceDateIso?: string
): RevenuePoint[] {
  const ref = referenceDateIso ? new Date(`${referenceDateIso}T00:00:00Z`) : new Date();
  const points: RevenuePoint[] = [];
  const map = new Map<string, RevenuePoint>();

  for (let i = months - 1; i >= 0; i--) {
    const d = new Date(Date.UTC(ref.getUTCFullYear(), ref.getUTCMonth() - i, 1));
    const key = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
    const label = d.toLocaleDateString('en-IN', { month: 'short', year: '2-digit', timeZone: 'UTC' });
    const pt: RevenuePoint = { key, label, revenue: 0, tax: 0, count: 0 };
    points.push(pt);
    map.set(key, pt);
  }

  for (const inv of invoices) {
    if (inv.invoiceType !== 'tax_invoice' && inv.invoiceType !== 'pos_receipt') continue;
    const key = inv.date.slice(0, 7);
    const target = map.get(key);
    if (target) {
      target.revenue = round2(target.revenue + inv.grandTotal);
      target.tax = round2(target.tax + inv.totalTax);
      target.count += 1;
    }
  }
  return points;
}

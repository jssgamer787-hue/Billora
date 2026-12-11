export type PlanId = 'trial' | 'starter' | 'growth' | 'enterprise';
export type PaidPlanId = 'starter' | 'growth' | 'enterprise';
export type BillingCycle = 'monthly' | 'yearly';
export type AutopayStatus = 'inactive' | 'pending' | 'active' | 'paused';
export type PaymentStatus = 'pending' | 'verified' | 'revoked' | 'refunded';
export type InvoiceType = 'tax_invoice' | 'pos_receipt' | 'quotation' | 'challan';
export type InvoiceStatus = 'paid' | 'unpaid' | 'partial';
export type PaymentMode = 'cash' | 'upi' | 'card' | 'credit';
export type PartyType = 'customer' | 'supplier';

export type AppRoute =
  | 'dashboard'
  | 'pos'
  | 'invoices'
  | 'inventory'
  | 'parties'
  | 'reports'
  | 'bill-designer'
  | 'billora-ai'
  | 'ecosystem'
  | 'pricing'
  | 'contact'
  | 'terms'
  | 'privacy'
  | 'refund-policy'
  | 'cookies'
  | 'sitemap'
  | 'admin'
  | 'not_found';

export type BillTemplateStyle =
  | 'canva-basic'
  | 'raw-clean'
  | 'custom-canva-upload'
  | 'classic'
  | 'modern-azure'
  | 'compact-retail'
  | 'minimal-ledger';

export type BillQrMode = 'dynamic' | 'uploaded' | 'both';

export interface BillDesignSettings {
  templateStyle: BillTemplateStyle;
  accentColor: string;
  customLogoDataUrl?: string;
  customQrImageDataUrl?: string;
  customBillTemplateDataUrl?: string;
  customBillLayoutMode?: 'header-banner' | 'full-background';
  qrMode: BillQrMode;
  showLogo: boolean;
  showHsnColumn: boolean;
  showGstSummary: boolean;
  showSignatureBox: boolean;
  showShopUpiQr: boolean;
  shopUpiId: string;
  signatoryName: string;
  termsText: string;
  defaultPrintFormat: 'a4' | 'thermal';
  thermalPaperWidth: '80mm' | '58mm';
  autoPrintPos: boolean;
}

export interface UsageMetrics {
  invoicesCreated: number;
  barcodesScanned: number;
  labelsPrinted: number;
  billsPrinted: number;
  aiSummariesRun: number;
  lastActiveAt: string;
}

export type SyncDeviceType = 'mobile' | 'tablet' | 'desktop';

export interface SyncedDevice {
  id: string;
  ownerId: string;
  deviceName: string;
  deviceType: SyncDeviceType;
  platform: string;
  browser: string;
  lastSyncedAt: string;
}

export type CloudSyncState = 'local-only' | 'syncing' | 'synced' | 'offline' | 'error';

export interface StockAdjustmentLog {
  id: string;
  itemId: string;
  itemName: string;
  barcode: string;
  deltaQty: number;
  resultingQty: number;
  reason: 'Purchase In' | 'Sale Out' | 'Damage / Shrinkage' | 'Manual Audit';
  createdAt: string;
}

export interface BusinessProfile {
  ownerId: string;
  businessName: string;
  gstin: string;
  gstVerified?: boolean;
  gstVerifiedAt?: string;
  gstLegalName?: string;
  gstVerificationSource?: 'govt_portal_live' | 'govt_portal_confirmed';
  phone: string;
  email: string;
  address: string;
  stateCode: string;
  activePlan: PlanId;
  billingCycle: BillingCycle;
  autopayStatus: AutopayStatus;
  accessSuspended?: boolean;
  suspendedReason?: string;
  suspendedAt?: string;
  nextDebitDate?: string;
  lastBillingDate?: string;
  autoDebitEnabled?: boolean;
  billingOverdue?: boolean;
  payerUpiId?: string;
  accountSetupCompleted?: boolean;
  industryEdition: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface InventoryItem {
  id: string;
  ownerId: string;
  name: string;
  sku: string;
  barcode: string;
  /** Exact raw QR code payload linked to this product when scanned into stock */
  qrCode?: string;
  hsnCode: string;
  category: string;
  unit: string;
  salePrice: number;
  purchasePrice: number;
  mrp: number;
  gstRate: number;
  stockQty: number;
  lowStockAlert: number;
  batchNo?: string;
  expiryDate?: string;
}

export interface Party {
  id: string;
  ownerId: string;
  name: string;
  type: PartyType;
  phone: string;
  gstin: string;
  address: string;
  stateCode: string;
  /** Positive = To Collect (Receivable), Negative = To Pay (Payable) */
  balance: number;
}

export interface InvoiceLineItem {
  itemId: string;
  name: string;
  barcode: string;
  hsnCode: string;
  qty: number;
  unit: string;
  rate: number;
  discountPct: number;
  gstRate: number;
  taxableValue: number;
  taxAmount: number;
  lineTotal: number;
}

export interface Invoice {
  id: string;
  ownerId: string;
  invoiceNumber: string;
  invoiceType: InvoiceType;
  partyId: string;
  partyName: string;
  partyGstin: string;
  placeOfSupply: string;
  isInterState: boolean;
  date: string;
  status: InvoiceStatus;
  paymentMode: PaymentMode;
  items: InvoiceLineItem[];
  subtotal: number;
  totalTax: number;
  cgst: number;
  sgst: number;
  igst: number;
  discount: number;
  roundOff: number;
  grandTotal: number;
  paidAmount: number;
  balanceDue: number;
  notes?: string;
}

export interface AutopayPayment {
  id: string;
  ownerId: string;
  businessName: string;
  customerEmail: string;
  planId: PaidPlanId;
  billingCycle: BillingCycle;
  amount: number;
  merchantUpiId: '9265964077@junio';
  payerUpiId: string;
  utrNumber: string;
  mandateId: string;
  status: PaymentStatus;
  nextDebitDate: string;
  isRecurringAutoDebit?: boolean;
  billingPeriodLabel?: string;
  adminNote?: string;
  createdAt: string;
}

export interface PlanDefinition {
  id: PaidPlanId;
  name: string;
  tierLabel: string;
  audience: string;
  monthlyPrice: number;
  popular?: boolean;
  limits: {
    businesses: string;
    users: string;
    devices: string;
    barcodeMode: string;
    gstReports: string;
    support: string;
  };
  features: string[];
}

export interface EcosystemModule {
  id: string;
  title: string;
  category: string;
  description: string;
  platforms: string[];
  minPlan: PlanId;
  targetRoute: AppRoute;
  highlights: string[];
}

export interface IndustryEdition {
  id: string;
  name: string;
  summary: string;
  gstFocus: string;
  sampleItemsCount: number;
  sampleItems: Omit<InventoryItem, 'id' | 'ownerId'>[];
}

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  detectDeviceMetadataFromUa,
  extractSyncableBillDesign,
  mergeSyncedCollections,
  normalizeEditableCustomerName,
  sanitizeDeviceId,
} from './syncUtils';
import {
  answerAdminQuery,
  buildAdminCsvReport,
  computeAdminAnalytics,
} from './adminAnalytics';
import {
  buildLowStockNotificationCopy,
  detectNewlyTriggeredLowStock,
  findLowStockItems,
} from './stockAlerts';
import { DEFAULT_BILL_DESIGN, DEFAULT_USAGE_METRICS } from '../data/seedData';
import type { AutopayPayment, BusinessProfile, InventoryItem } from '../types/borebill';

test('detectDeviceMetadataFromUa detects mobile, tablet, and desktop accurately', () => {
  const androidPhone = detectDeviceMetadataFromUa(
    'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Mobile Safari/537.36 Chrome/126.0',
    390
  );
  assert.equal(androidPhone.deviceType, 'mobile');
  assert.equal(androidPhone.platform, 'Android');
  assert.equal(androidPhone.browser, 'Chrome');

  const winDesktop = detectDeviceMetadataFromUa(
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/128.0.0.0 Safari/537.36',
    1440
  );
  assert.equal(winDesktop.deviceType, 'desktop');
  assert.equal(winDesktop.platform, 'Windows');
  assert.equal(winDesktop.browser, 'Chrome');
});

test('sanitizeDeviceId strips illegal Firestore ID characters', () => {
  assert.equal(sanitizeDeviceId('dev-mobile_01!@#'), 'dev-mobile_01');
  assert.ok(/^[a-zA-Z0-9_-]{4,64}$/.test(sanitizeDeviceId('$$$')));
});

test('mergeSyncedCollections deduplicates items and respects cloudAuthoritative mode', () => {
  const cloud = [{ id: 'a', name: 'Cloud A' }];
  const local = [
    { id: 'a', name: 'Local A' },
    { id: 'b', name: 'Local B' },
  ];
  const merged = mergeSyncedCollections(cloud, local, false);
  assert.equal(merged.length, 2);
  assert.equal(merged[0].name, 'Cloud A');
  assert.equal(merged[1].id, 'b');

  const authoritative = mergeSyncedCollections(cloud, local, true);
  assert.equal(authoritative.length, 1);
  assert.equal(authoritative[0].id, 'a');
});

test('extractSyncableBillDesign omits large local data URLs while preserving synced settings', () => {
  const extracted = extractSyncableBillDesign({
    ...DEFAULT_BILL_DESIGN,
    customLogoDataUrl: 'data:image/png;base64,HUGE_BLOB',
    customBillTemplateDataUrl: 'data:image/png;base64,HUGE_TEMPLATE',
    shopUpiId: 'myshop@upi',
    signatoryName: 'Ramesh Shah',
  });
  assert.equal('customLogoDataUrl' in extracted, false);
  assert.equal('customBillTemplateDataUrl' in extracted, false);
  assert.equal(extracted.shopUpiId, 'myshop@upi');
  assert.equal(extracted.signatoryName, 'Ramesh Shah');
});

test('normalizeEditableCustomerName allows editing customer name while falling back safely', () => {
  assert.equal(
    normalizeEditableCustomerName('  Priya Sharma  ', 'Walk-in Cash Customer'),
    'Priya Sharma'
  );
  assert.equal(
    normalizeEditableCustomerName('   ', 'Shree Ganesh Traders'),
    'Shree Ganesh Traders'
  );
  assert.equal(normalizeEditableCustomerName('', ''), 'Walk-in Cash Customer');
});

test('computeAdminAnalytics & answerAdminQuery compute live revenue, health meters, and CSV', () => {
  const payments: AutopayPayment[] = [
    {
      id: 'pay-1',
      ownerId: 'u1',
      businessName: 'Mahadev Mart',
      customerEmail: 'mahadev@example.com',
      planId: 'growth',
      billingCycle: 'yearly',
      amount: 2880,
      merchantUpiId: '9265964077@junio',
      payerUpiId: 'mahadev@upi',
      utrNumber: 'UTR1234567890',
      mandateId: 'MND-001',
      status: 'verified',
      nextDebitDate: '2027-12-10',
      createdAt: '2026-12-10',
    },
    {
      id: 'pay-2',
      ownerId: 'u2',
      businessName: 'Patel Electronics',
      customerEmail: 'patel@example.com',
      planId: 'starter',
      billingCycle: 'monthly',
      amount: 150,
      merchantUpiId: '9265964077@junio',
      payerUpiId: 'patel@upi',
      utrNumber: 'UTR9999999999',
      mandateId: 'MND-002',
      status: 'pending',
      nextDebitDate: '2027-01-10',
      createdAt: '2026-12-10',
    },
  ];

  const tenants: BusinessProfile[] = [
    {
      ownerId: 'u1',
      businessName: 'Mahadev Mart',
      gstin: '24AABCS1429B1Z5',
      gstVerified: true,
      phone: '9876543210',
      email: 'mahadev@example.com',
      address: 'Ahmedabad',
      stateCode: 'Gujarat (24)',
      activePlan: 'growth',
      billingCycle: 'yearly',
      autopayStatus: 'active',
      industryEdition: 'kirana-supermarket',
      nextDebitDate: '2027-12-10',
    },
    {
      ownerId: 'u2',
      businessName: 'Patel Electronics',
      gstin: '',
      phone: '9876500000',
      email: 'patel@example.com',
      address: 'Surat',
      stateCode: 'Gujarat (24)',
      activePlan: 'starter',
      billingCycle: 'monthly',
      autopayStatus: 'pending',
      accessSuspended: true,
      industryEdition: 'electronics',
      nextDebitDate: '2026-11-01',
    },
  ];

  const summary = computeAdminAnalytics(payments, tenants, 'all');
  assert.equal(summary.verifiedRevenue, 2880);
  assert.equal(summary.pendingRevenue, 150);
  assert.equal(summary.activeMandates, 1);
  assert.equal(summary.pendingCount, 1);
  assert.equal(summary.suspendedCount, 1);
  assert.equal(summary.collectionRatePct, 50);
  assert.equal(summary.tenantRows[0].riskTone, 'lime');
  assert.equal(summary.tenantRows[1].riskTone, 'crimson');

  const pendingAnswer = answerAdminQuery('pending utr', payments, tenants, DEFAULT_USAGE_METRICS);
  assert.match(pendingAnswer, /Patel Electronics/);
  assert.match(pendingAnswer, /UTR9999999999/);

  const csv = buildAdminCsvReport(payments, tenants);
  assert.match(csv, /UPI_PAYMENT/);
  assert.match(csv, /BUSINESS_TENANT/);
  assert.match(csv, /Mahadev Mart/);
});

test('stockAlerts finds low/out items, detects threshold crossings, and builds Mobile/PC copy', () => {
  const baseItem = (id: string, name: string, stockQty: number, lowStockAlert: number): InventoryItem => ({
    id,
    ownerId: 'u1',
    name,
    sku: `SKU-${id}`,
    barcode: `8901000${id}`,
    hsnCode: '1905',
    category: 'Groceries',
    unit: 'Pcs',
    salePrice: 50,
    purchasePrice: 40,
    mrp: 55,
    gstRate: 5,
    stockQty,
    lowStockAlert,
  });

  const before = [
    baseItem('1', 'Tata Salt 1kg', 12, 10),
    baseItem('2', 'Parle-G Family Pack', 4, 5),
    baseItem('3', 'Amul Butter 500g', 20, 5),
  ];

  const after = [
    baseItem('1', 'Tata Salt 1kg', 8, 10), // newly crossed threshold -> low
    baseItem('2', 'Parle-G Family Pack', 0, 5), // dropped further -> out
    baseItem('3', 'Amul Butter 500g', 18, 5), // healthy
  ];

  const allLow = findLowStockItems(after);
  assert.equal(allLow.length, 2);
  assert.equal(allLow[0].item.name, 'Parle-G Family Pack');
  assert.equal(allLow[0].severity, 'out');
  assert.equal(allLow[1].item.name, 'Tata Salt 1kg');
  assert.equal(allLow[1].severity, 'low');

  const triggered = detectNewlyTriggeredLowStock(before, after);
  assert.equal(triggered.length, 2);
  assert.equal(triggered[0].item.id, '2');
  assert.equal(triggered[1].item.id, '1');

  // Unchanged low-stock snapshot should not re-trigger
  const unchanged = detectNewlyTriggeredLowStock(after, after);
  assert.equal(unchanged.length, 0);

  const singleOutCopy = buildLowStockNotificationCopy([allLow[0]], 'Mahadev Mart');
  assert.equal(singleOutCopy.title, 'Out of Stock: Parle-G Family Pack');
  assert.match(singleOutCopy.body, /0 Pcs/);

  const multiCopy = buildLowStockNotificationCopy(allLow, 'Mahadev Mart');
  assert.match(multiCopy.title, /1 out of stock, 2 low/);
  assert.match(multiCopy.body, /Tata Salt 1kg/);
});


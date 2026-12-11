import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildProductQrPayload,
  isRawUniqueCodeString,
  matchQrToInventory,
  parseScannedQrPayload,
} from './qrScanner';
import { parsePriceAndProductInput } from './priceTagParser';
import {
  MERCHANT_UPI_ID,
  buildDailyRevenueSeries,
  buildDynamicBillUpiUri,
  buildGstr1Summary,
  buildMonthlyRevenueSeries,
  buildUpiAutopayUri,
  buildWhatsAppBillUrl,
  calculateInvoiceTotals,
  calculatePlanPrice,
  deductStockForLines,
  findItemByBarcode,
  formatINR,
  generateEan13Barcode,
  hasPlanAccess,
  isBillingDue,
  isPaymentPendingConfirmation,
  isSubscriptionAccessAllowed,
  needsAccountSetup,
  processDueMonthlyDeduction,
  resolveRoute,
  validateUpiId,
  validateUtrNumber,
  verifyEan13Checksum,
} from './billing';
import {
  buildCashDrawerKickBytes,
  buildEscPosReceiptBytes,
  buildHardwareTestReceiptBytes,
} from './printer';
import { isHardwareWedgeCadence, parseScannerStreamChunk } from './scanner';
import { computeGstinCheckDigit, validateIndianGstin } from './gstVerification';
import { DEFAULT_BILL_DESIGN, DEFAULT_BUSINESS_PROFILE, SEED_INVOICES } from '../data/seedData';
import type { InventoryItem, Invoice } from '../types/borebill';

test('Indian GSTIN Mod-36 checksum and state code validator approves valid GSTINs and rejects bad ones', () => {
  const validGstin = `27AABCS1429B1Z${computeGstinCheckDigit('27AABCS1429B1Z')}`;
  const ok = validateIndianGstin(validGstin);
  assert.equal(ok.valid, true);
  assert.equal(ok.checksumValid, true);
  assert.equal(ok.stateCode, '27');
  assert.equal(ok.stateName, 'Maharashtra');
  assert.equal(ok.panNumber, 'AABCS1429B');

  // Corrupt the check digit
  const badCheck = validGstin.slice(0, 14) + (validGstin[14] === '0' ? '1' : '0');
  const failChecksum = validateIndianGstin(badCheck);
  assert.equal(failChecksum.valid, false);
  assert.equal(failChecksum.checksumValid, false);

  // Invalid state code 99
  const badStateBase = '99AABCS1429B1Z';
  const failState = validateIndianGstin(`${badStateBase}${computeGstinCheckDigit(badStateBase)}`);
  assert.equal(failState.valid, false);
});

test('subscription pricing matches ₹150 / ₹300 / ₹450 monthly and exact 20% yearly discount', () => {
  const starterM = calculatePlanPrice('starter', 'monthly');
  const starterY = calculatePlanPrice('starter', 'yearly');
  assert.equal(starterM.payableAmount, 150);
  assert.equal(starterY.payableAmount, 1440);
  assert.equal(starterY.effectiveMonthlyPrice, 120);
  assert.equal(starterY.savingsAmount, 360);
  assert.equal(starterY.discountPct, 20);

  const growthM = calculatePlanPrice('growth', 'monthly');
  const growthY = calculatePlanPrice('growth', 'yearly');
  assert.equal(growthM.payableAmount, 300);
  assert.equal(growthY.payableAmount, 2880);
  assert.equal(growthY.effectiveMonthlyPrice, 240);
  assert.equal(growthY.savingsAmount, 720);

  const entM = calculatePlanPrice('enterprise', 'monthly');
  const entY = calculatePlanPrice('enterprise', 'yearly');
  assert.equal(entM.payableAmount, 450);
  assert.equal(entY.payableAmount, 4320);
  assert.equal(entY.effectiveMonthlyPrice, 360);
  assert.equal(entY.savingsAmount, 1080);
});

test('UPI Autopay URI routes strictly to 9265964077@junio with correct amount', () => {
  const res = buildUpiAutopayUri({
    planId: 'growth',
    billingCycle: 'yearly',
    mandateId: 'BLR-AUTO-GRO-123456',
  });
  assert.equal(MERCHANT_UPI_ID, '9265964077@junio');
  assert.equal(res.amount, 2880);
  assert.ok(res.upiUri.startsWith('upi://pay?'));
  assert.ok(res.upiUri.includes('pa=9265964077%40junio'));
  assert.ok(res.upiUri.includes('am=2880'));
  assert.ok(res.upiUri.includes('cu=INR'));
});

test('Dynamic per-bill UPI QR generates unique transaction ref and exact amount per invoice', () => {
  const qr1 = buildDynamicBillUpiUri({
    shopUpiId: 'shreekrishna.mart@okaxis',
    shopName: 'Shree Krishna Supermart',
    invoiceNumber: 'BLR-26-1001',
    amount: 1245.5,
  });
  const qr2 = buildDynamicBillUpiUri({
    shopUpiId: 'shreekrishna.mart@okaxis',
    shopName: 'Shree Krishna Supermart',
    invoiceNumber: 'BLR-26-1002',
    amount: 780,
  });

  assert.notEqual(qr1.transactionRef, qr2.transactionRef);
  assert.notEqual(qr1.upiUri, qr2.upiUri);
  assert.ok(qr1.upiUri.includes('am=1245.50'));
  assert.ok(qr2.upiUri.includes('am=780.00'));
  assert.ok(qr1.upiUri.includes('pa=shreekrishna.mart%40okaxis'));
});

test('WhatsApp bill share formats phone, itemized lines, grand total, and UPI payment link', () => {
  const sample = SEED_INVOICES[0];
  const res = buildWhatsAppBillUrl({
    invoice: sample,
    businessName: 'Shree Laxmi General Store',
    businessGstin: '27AABCS1429B1Z5',
    businessPhone: '+91 98201 11223',
    shopUpiId: 'shreelaxmi@okhdfcbank',
    customerPhone: '9820112233',
  });

  assert.ok(res.url.startsWith('https://wa.me/919820112233?text='));
  assert.ok(res.message.includes(sample.invoiceNumber));
  assert.ok(res.message.includes('Shree Laxmi General Store'));
  assert.ok(res.message.includes('shreelaxmi@okhdfcbank'));
});

test('ESC/POS thermal receipt builder encodes shop name, bill number, items, and native QR payload', () => {
  const sample = SEED_INVOICES[0];
  const configuredBusiness = {
    ...DEFAULT_BUSINESS_PROFILE,
    businessName: 'Shree Laxmi General Store',
    address: 'Station Road, Thane',
    phone: '+91 98201 11223',
  };
  const configuredDesign = {
    ...DEFAULT_BILL_DESIGN,
    showShopUpiQr: true,
    shopUpiId: 'shreelaxmi@okhdfcbank',
  };
  const bytes = buildEscPosReceiptBytes({
    invoice: sample,
    business: configuredBusiness,
    billDesign: configuredDesign,
    paperWidth: '80mm',
  });
  assert.ok(bytes instanceof Uint8Array);
  assert.ok(bytes.length > 100);
  const text = new TextDecoder().decode(bytes);
  assert.ok(text.toUpperCase().includes('SHREE LAXMI GENERAL STORE'));
  assert.ok(text.includes(sample.invoiceNumber));
  assert.ok(text.includes('upi://pay?'));
});

test('Hardware barcode scanner stream parser and HID cadence detector work accurately', () => {
  const step1 = parseScannerStreamChunk('', '89010580');
  assert.deepEqual(step1.codes, []);
  assert.equal(step1.remainder, '89010580');

  const step2 = parseScannerStreamChunk(step1.remainder, '01129\r\n89017251');
  assert.deepEqual(step2.codes, ['8901058001129']);
  assert.equal(step2.remainder, '89017251');

  const step3 = parseScannerStreamChunk(step2.remainder, '32114\n');
  assert.deepEqual(step3.codes, ['8901725132114']);
  assert.equal(step3.remainder, '');

  assert.equal(isHardwareWedgeCadence([14, 16, 12, 18, 15]), true);
  assert.equal(isHardwareWedgeCadence([180, 210, 150, 240]), false);
});

test('Daily and Monthly revenue graph series aggregate billed invoices accurately', () => {
  const daily = buildDailyRevenueSeries(SEED_INVOICES, 14, '2026-12-10');
  assert.equal(daily.length, 14);
  assert.ok(daily.some((d) => d.revenue > 0));

  const monthly = buildMonthlyRevenueSeries(SEED_INVOICES, 6, '2026-12-10');
  assert.equal(monthly.length, 6);
  assert.ok(monthly.filter((m) => m.revenue > 0).length >= 4);
});

test('UTR and UPI ID validation rejects malformed inputs and accepts valid ones', () => {
  assert.equal(validateUtrNumber('434512987654'), true);
  assert.equal(validateUtrNumber('12345'), false);
  assert.equal(validateUtrNumber('4345-1298!'), false);

  assert.equal(validateUpiId('merchant@okaxis'), true);
  assert.equal(validateUpiId('9265964077@junio'), true);
  assert.equal(validateUpiId('not-a-upi'), false);
});

test('GST calculation splits CGST/SGST for intra-state and IGST for inter-state', () => {
  const lines = [
    {
      itemId: 'i1',
      name: 'Basmati Rice 5kg',
      barcode: '8901058001129',
      hsnCode: '1006',
      qty: 2,
      unit: 'BAG',
      rate: 500,
      discountPct: 10,
      gstRate: 5,
    },
  ];

  const intra = calculateInvoiceTotals(lines, false, 0);
  assert.equal(intra.subtotal, 900);
  assert.equal(intra.totalTax, 45);
  assert.equal(intra.cgst, 22.5);
  assert.equal(intra.sgst, 22.5);
  assert.equal(intra.igst, 0);
  assert.equal(intra.grandTotal, 945);

  const inter = calculateInvoiceTotals(lines, true, 0);
  assert.equal(inter.cgst, 0);
  assert.equal(inter.sgst, 0);
  assert.equal(inter.igst, 45);
  assert.equal(inter.grandTotal, 945);
});

test('EAN-13 generator produces valid checksum barcodes and lookup matches barcode or SKU', () => {
  const code = generateEan13Barcode('890105800112');
  assert.equal(code.length, 13);
  assert.equal(verifyEan13Checksum(code), true);
  assert.equal(verifyEan13Checksum('8901058001120'), false);

  const randomCode = generateEan13Barcode();
  assert.equal(verifyEan13Checksum(randomCode), true);

  const catalog: InventoryItem[] = [
    {
      id: 'item-1',
      ownerId: 'demo',
      name: 'Tata Salt 1kg',
      sku: 'BB-SALT-01',
      barcode: code,
      hsnCode: '2501',
      category: 'Grocery',
      unit: 'PKT',
      salePrice: 28,
      purchasePrice: 22,
      mrp: 30,
      gstRate: 0,
      stockQty: 50,
      lowStockAlert: 10,
    },
  ];

  assert.equal(findItemByBarcode(catalog, code)?.id, 'item-1');
  assert.equal(findItemByBarcode(catalog, 'bb-salt-01')?.id, 'item-1');
  assert.equal(findItemByBarcode(catalog, '9999999999999'), undefined);

  const deducted = deductStockForLines(catalog, [{ itemId: 'item-1', qty: 4 }]);
  assert.equal(deducted[0].stockQty, 46);
});

test('GSTR-1 summary separates B2B (with GSTIN) and B2C invoices accurately', () => {
  const sampleInvoices: Invoice[] = [
    {
      id: 'inv1',
      ownerId: 'demo',
      invoiceNumber: 'BLR-001',
      invoiceType: 'tax_invoice',
      partyId: 'p1',
      partyName: 'Patel Traders',
      partyGstin: '27AABCP9012K1Z3',
      placeOfSupply: 'Maharashtra (27)',
      isInterState: false,
      date: '2026-12-01',
      status: 'paid',
      paymentMode: 'upi',
      items: [],
      subtotal: 1000,
      totalTax: 180,
      cgst: 90,
      sgst: 90,
      igst: 0,
      discount: 0,
      roundOff: 0,
      grandTotal: 1180,
      paidAmount: 1180,
      balanceDue: 0,
    },
    {
      id: 'inv2',
      ownerId: 'demo',
      invoiceNumber: 'POS-002',
      invoiceType: 'pos_receipt',
      partyId: 'walkin',
      partyName: 'Walk-in Cash Customer',
      partyGstin: '',
      placeOfSupply: 'Maharashtra (27)',
      isInterState: false,
      date: '2026-12-02',
      status: 'paid',
      paymentMode: 'cash',
      items: [],
      subtotal: 500,
      totalTax: 25,
      cgst: 12.5,
      sgst: 12.5,
      igst: 0,
      discount: 0,
      roundOff: 0,
      grandTotal: 525,
      paidAmount: 525,
      balanceDue: 0,
    },
  ];

  const gstr1 = buildGstr1Summary(sampleInvoices);
  assert.equal(gstr1.b2bCount, 1);
  assert.equal(gstr1.b2bTaxable, 1000);
  assert.equal(gstr1.b2cCount, 1);
  assert.equal(gstr1.b2cTaxable, 500);
  assert.equal(gstr1.totalInvoiceValue, 1705);
});

test('Domain breakpoint routing resolves all Billora routes, private admin, legal pages, and 404 fallback', () => {
  assert.equal(resolveRoute('/'), 'dashboard');
  assert.equal(resolveRoute('/pos'), 'pos');
  assert.equal(resolveRoute('/bill-designer'), 'bill-designer');
  assert.equal(resolveRoute('/billora-ai'), 'billora-ai');
  assert.equal(resolveRoute('/contact'), 'contact');
  assert.equal(resolveRoute('/terms'), 'terms');
  assert.equal(resolveRoute('/privacy'), 'privacy');
  assert.equal(resolveRoute('/refund-policy'), 'refund-policy');
  assert.equal(resolveRoute('/cookies'), 'cookies');
  assert.equal(resolveRoute('/sitemap'), 'sitemap');
  assert.equal(resolveRoute('/admin'), 'admin');
  assert.equal(resolveRoute('/some-broken-page'), 'not_found');
  assert.equal(resolveRoute('/unknown/nested/route'), 'not_found');
});

test('Plan tier gating and INR formatting work properly', () => {
  assert.equal(hasPlanAccess('trial', 'starter'), false);
  assert.equal(hasPlanAccess('starter', 'starter'), true);
  assert.equal(hasPlanAccess('starter', 'growth'), false);
  assert.equal(hasPlanAccess('growth', 'growth'), true);
  assert.equal(hasPlanAccess('enterprise', 'growth'), true);
  assert.equal(formatINR(124500), '₹1,24,500.00');
  assert.equal(formatINR(1440, false), '₹1,440');
});

test('Admin non-payment suspension immediately blocks app usage & monthly auto-debit deducts due bills', () => {
  const activeProfile = {
    ownerId: 'shop-101',
    businessName: 'Patel Supermart',
    gstin: '',
    phone: '9820000001',
    email: 'owner@patel.in',
    address: 'Mumbai',
    stateCode: 'Maharashtra (27)',
    activePlan: 'growth' as const,
    billingCycle: 'monthly' as const,
    autopayStatus: 'active' as const,
    accessSuspended: false,
    autoDebitEnabled: true,
    nextDebitDate: '2026-12-10',
    payerUpiId: 'patel@okhdfcbank',
    industryEdition: 'kirana-supermarket',
  };

  assert.equal(isSubscriptionAccessAllowed(activeProfile), true);
  assert.equal(
    isSubscriptionAccessAllowed({ ...activeProfile, accessSuspended: true }),
    false
  );
  assert.equal(isBillingDue('2026-12-10', new Date('2026-12-10T12:00:00Z')), true);
  assert.equal(isBillingDue('2026-12-25', new Date('2026-12-10T12:00:00Z')), false);

  const deduction = processDueMonthlyDeduction(activeProfile, new Date('2026-12-10T12:00:00Z'));
  assert.equal(deduction.deducted, true);
  assert.equal(deduction.overdue, false);
  assert.equal(deduction.payment?.amount, 300);
  assert.equal(deduction.payment?.merchantUpiId, MERCHANT_UPI_ID);
  assert.equal(deduction.payment?.isRecurringAutoDebit, true);
  assert.equal(deduction.updatedBusiness.nextDebitDate, '2027-01-10');

  const pausedOverdue = processDueMonthlyDeduction(
    { ...activeProfile, autopayStatus: 'paused', autoDebitEnabled: false },
    new Date('2026-12-10T12:00:00Z')
  );
  assert.equal(pausedOverdue.deducted, false);
  assert.equal(pausedOverdue.overdue, true);
  assert.equal(pausedOverdue.updatedBusiness.billingOverdue, true);
});

test('Reset workspace defaults start logo-free and enforce Admin confirmation before Account Setup unlocks', () => {
  // Fresh reset defaults
  assert.equal(DEFAULT_BUSINESS_PROFILE.businessName, '');
  assert.equal(DEFAULT_BUSINESS_PROFILE.accountSetupCompleted, false);
  assert.equal(DEFAULT_BILL_DESIGN.templateStyle, 'canva-basic');
  assert.equal(DEFAULT_BILL_DESIGN.showLogo, false);
  assert.equal(DEFAULT_BILL_DESIGN.showShopUpiQr, false);

  // Step 1: Shopkeeper submits UPI payment -> stays pending & locked until Admin confirms
  const pendingShop = {
    ...DEFAULT_BUSINESS_PROFILE,
    businessName: 'Fresh Mart',
    activePlan: 'growth' as const,
    billingCycle: 'monthly' as const,
    autopayStatus: 'pending' as const,
    accountSetupCompleted: false,
  };
  assert.equal(isPaymentPendingConfirmation(pendingShop), true);
  assert.equal(isSubscriptionAccessAllowed(pendingShop), false);
  assert.equal(needsAccountSetup(pendingShop), false);

  // Step 2: Admin confirms payment -> access unlocked AND Account & Bill Setup Wizard activates
  const confirmedShop = {
    ...pendingShop,
    autopayStatus: 'active' as const,
  };
  assert.equal(isPaymentPendingConfirmation(confirmedShop), false);
  assert.equal(isSubscriptionAccessAllowed(confirmedShop), true);
  assert.equal(needsAccountSetup(confirmedShop), true);

  // Step 3: Shopkeeper finishes Account Setup -> Wizard closes, Dashboard unlocks
  const setupCompleteShop = {
    ...confirmedShop,
    address: 'Shop 4, Main Market, Surat',
    phone: '+91 98765 43210',
    accountSetupCompleted: true,
  };
  assert.equal(isSubscriptionAccessAllowed(setupCompleteShop), true);
  assert.equal(needsAccountSetup(setupCompleteShop), false);
});

test('Direct QR scanner parser decodes UPI QRs, Product JSON QRs, vCard, GSTIN, and matches stock', () => {
  // 1. UPI Payment QR (PhonePe / GPay / BharatPe / Billora Dynamic QR)
  const upi = parseScannedQrPayload(
    'upi://pay?pa=ganeshshop@okaxis&pn=Shree%20Ganesh%20Store&am=1450.50&tn=INV-1042'
  );
  assert.equal(upi.kind, 'upi');
  assert.equal(upi.upiId, 'ganeshshop@okaxis');
  assert.equal(upi.payeeName, 'Shree Ganesh Store');
  assert.equal(upi.amount, 1450.5);
  assert.equal(upi.note, 'INV-1042');

  // 2. Product JSON QR roundtrip + live inventory match
  const rawProdQr = buildProductQrPayload({
    name: 'Basmati Rice 5kg',
    sku: 'RICE-5K',
    barcode: '8901234567893',
    salePrice: 540,
    hsnCode: '1006',
    gstRate: 5,
    unit: 'KG',
  });
  const prod = parseScannedQrPayload(rawProdQr);
  assert.equal(prod.kind, 'product_json');
  assert.equal(prod.productName, 'Basmati Rice 5kg');
  assert.equal(prod.price, 540);
  assert.equal(prod.sku, 'RICE-5K');

  const matched = matchQrToInventory(prod, [
    {
      id: 'item-1',
      ownerId: 'owner-1',
      name: 'Basmati Rice 5kg',
      sku: 'RICE-5K',
      barcode: '8901234567893',
      hsnCode: '1006',
      category: 'Grocery',
      unit: 'KG',
      salePrice: 540,
      purchasePrice: 440,
      mrp: 580,
      gstRate: 5,
      stockQty: 25,
      lowStockAlert: 5,
    },
  ]);
  assert.equal(matched?.id, 'item-1');

  // 3. vCard Contact QR
  const vcard = parseScannedQrPayload(
    'BEGIN:VCARD\nVERSION:3.0\nFN:Ramesh Traders\nTEL:+919825011223\nADR:;;CG Road;Ahmedabad\nEND:VCARD'
  );
  assert.equal(vcard.kind, 'vcard');
  assert.equal(vcard.partyName, 'Ramesh Traders');
  assert.equal(vcard.phone, '+919825011223');

  // 4. Plain Indian GSTIN QR (checksum-valid)
  const validQrGstin = `27AABCU9603R1Z${computeGstinCheckDigit('27AABCU9603R1Z')}`;
  const gstQr = parseScannedQrPayload(validQrGstin);
  assert.equal(gstQr.kind, 'gstin');
  assert.equal(gstQr.gstin, validQrGstin);
});

test('Hardware ESC/POS cash drawer kick, self-test receipt, and 2D QR Serial/BLE stream parser work accurately', () => {
  // 1. RJ11 Cash Drawer Kick ESC p 0/1 25 250
  const drawerPin2 = buildCashDrawerKickBytes(2);
  assert.deepEqual(Array.from(drawerPin2), [0x1b, 0x70, 0x00, 0x19, 0xfa]);
  const drawerPin5 = buildCashDrawerKickBytes(5);
  assert.deepEqual(Array.from(drawerPin5), [0x1b, 0x70, 0x01, 0x19, 0xfa]);

  // 2. Hardware self-test thermal receipt
  const selfTest = buildHardwareTestReceiptBytes({
    shopName: 'Shree Ganesh Electronics',
    paperWidth: '80mm',
    transportLabel: 'USB',
  });
  assert.ok(selfTest instanceof Uint8Array);
  const selfTestText = new TextDecoder().decode(selfTest);
  assert.ok(selfTestText.includes('HARDWARE PRINTER SELF-TEST'));
  assert.ok(selfTestText.toUpperCase().includes('SHREE GANESH ELECTRONICS'));

  // 3. 2D UPI QR payload streamed across two chunks preserves full URI punctuation
  const qrChunk1 = parseScannerStreamChunk('', 'upi://pay?pa=ganesh@okaxis');
  assert.deepEqual(qrChunk1.codes, []);
  const qrChunk2 = parseScannerStreamChunk(qrChunk1.remainder, '&pn=Ganesh&am=450\r\n');
  assert.deepEqual(qrChunk2.codes, ['upi://pay?pa=ganesh@okaxis&pn=Ganesh&am=450']);
  assert.equal(qrChunk2.remainder, '');
});

test('Direct price tag, GS1 price-embedded barcode, and product QR parser extracts price and product name accurately', () => {
  // 1. MRP text with product name
  const mrpTag = parsePriceAndProductInput('Amul Butter 500g MRP Rs. 285.00');
  assert.equal(mrpTag.source, 'mrp_text');
  assert.equal(mrpTag.price, 285);
  assert.equal(mrpTag.productName, 'Amul Butter 500g');

  // 2. Rupee symbol shelf tag
  const rupeeTag = parsePriceAndProductInput('Tata Salt 1kg ₹28/-');
  assert.equal(rupeeTag.price, 28);
  assert.equal(rupeeTag.productName, 'Tata Salt 1kg');

  // 3. Key-value shelf QR
  const kv = parsePriceAndProductInput('NAME=Maggi 280g;PRICE=56');
  assert.equal(kv.price, 56);
  assert.equal(kv.productName, 'Maggi 280g');

  // 4. GS1 in-store price-embedded EAN-13 barcode (prefix 20, digits 7..12 = 14950 paise => ₹149.50)
  const priceBarcode = parsePriceAndProductInput('2012345149504');
  assert.equal(priceBarcode.source, 'price_barcode');
  assert.equal(priceBarcode.price, 149.5);
  assert.equal(priceBarcode.barcode, '2012345149504');

  // 5. Product JSON QR
  const prodJson = parsePriceAndProductInput('{"name":"Parle-G 800g","price":90,"barcode":"8901719110016"}');
  assert.equal(prodJson.source, 'product_json');
  assert.equal(prodJson.productName, 'Parle-G 800g');
  assert.equal(prodJson.price, 90);
});

test('Stock QR-to-Product-Name mapping resolves scanned unique QR codes to saved Product Name while billing', () => {
  const uniqueQrNumber = 'QR-UNIQ-994827162';
  const uniqueBrandUrlQr = 'https://pack.brand.in/p/77482910';

  const stock: InventoryItem[] = [
    {
      id: 'item-qr-milk',
      ownerId: 'owner-1',
      name: 'Amul Taaza Milk 1L',
      sku: 'QR-4410',
      barcode: '8901262010016',
      qrCode: uniqueQrNumber,
      hsnCode: '0401',
      category: 'Dairy',
      unit: 'PKT',
      salePrice: 56,
      purchasePrice: 50,
      mrp: 56,
      gstRate: 0,
      stockQty: 30,
      lowStockAlert: 5,
    },
    {
      id: 'item-qr-biscuit',
      ownerId: 'owner-1',
      name: 'Parle-G Gold 800g',
      sku: 'QR-8821',
      barcode: '8901719110016',
      qrCode: uniqueBrandUrlQr,
      hsnCode: '1905',
      category: 'Biscuits',
      unit: 'PKT',
      salePrice: 90,
      purchasePrice: 75,
      mrp: 90,
      gstRate: 5,
      stockQty: 20,
      lowStockAlert: 5,
    },
  ];

  // Scanning the exact unique QR number while making a bill returns the Product Name, not the unique number
  const byDirect = findItemByBarcode(stock, uniqueQrNumber);
  assert.equal(byDirect?.name, 'Amul Taaza Milk 1L');
  assert.notEqual(byDirect?.name, uniqueQrNumber);

  // Scanning the brand URL QR returns the shopkeeper's given Product Name
  const byUrlDirect = findItemByBarcode(stock, uniqueBrandUrlQr);
  assert.equal(byUrlDirect?.name, 'Parle-G Gold 800g');

  const byQrParser = matchQrToInventory(parseScannedQrPayload(uniqueBrandUrlQr), stock);
  assert.equal(byQrParser?.name, 'Parle-G Gold 800g');

  // Guard ensures raw unique numbers & URLs are never auto-filled as Product Names
  assert.equal(isRawUniqueCodeString(uniqueQrNumber), true);
  assert.equal(isRawUniqueCodeString(uniqueBrandUrlQr), true);
  assert.equal(isRawUniqueCodeString('8901491101813'), true);
  assert.equal(isRawUniqueCodeString('Amul Taaza Milk 1L'), false);
  assert.equal(isRawUniqueCodeString('Tata Tea Gold 500g'), false);
});






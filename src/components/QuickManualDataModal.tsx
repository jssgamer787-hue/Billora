import React, { useEffect, useState } from 'react';
import {
  Boxes,
  CheckCircle2,
  FilePlus2,
  Plus,
  Users,
  X,
} from 'lucide-react';
import type {
  BusinessProfile,
  InventoryItem,
  Invoice,
  InvoiceStatus,
  Party,
  PartyType,
  PaymentMode,
} from '../types/borebill';
import {
  calculateInvoiceTotals,
  formatINR,
  generateEan13Barcode as generateValidEan13,
} from '../utils/billing';

export type ManualDataTab = 'item' | 'party' | 'sale';

interface QuickManualDataModalProps {
  isOpen: boolean;
  initialTab: ManualDataTab;
  business: BusinessProfile;
  parties: Party[];
  invoiceCount: number;
  onClose: () => void;
  onAddItem: (item: InventoryItem) => void;
  onAddParty: (party: Party) => void;
  onCreateInvoice: (invoice: Invoice) => void;
}

const INDIAN_STATES = [
  'Gujarat (24)',
  'Maharashtra (27)',
  'Delhi (07)',
  'Karnataka (29)',
  'Tamil Nadu (33)',
  'Rajasthan (08)',
  'Uttar Pradesh (09)',
  'West Bengal (19)',
  'Telangana (36)',
  'Madhya Pradesh (23)',
];

const ITEM_UNITS = ['PCS', 'KG', 'GM', 'LTR', 'BOX', 'PKT', 'MTR', 'DOZ', 'SET'];

export function QuickManualDataModal({
  isOpen,
  initialTab,
  business,
  parties,
  invoiceCount,
  onClose,
  onAddItem,
  onAddParty,
  onCreateInvoice,
}: QuickManualDataModalProps) {
  const [activeTab, setActiveTab] = useState<ManualDataTab>(initialTab);
  const [savedNotice, setSavedNotice] = useState('');
  const [error, setError] = useState('');

  // --- Tab 1: Manual Product / Stock ---
  const [itemName, setItemName] = useState('');
  const [itemCategory, setItemCategory] = useState('General');
  const [itemUnit, setItemUnit] = useState('PCS');
  const [itemSalePrice, setItemSalePrice] = useState('');
  const [itemPurchasePrice, setItemPurchasePrice] = useState('');
  const [itemStockQty, setItemStockQty] = useState('10');
  const [itemLowAlert, setItemLowAlert] = useState('5');
  const [itemGstRate, setItemGstRate] = useState(business.gstVerified ? '18' : '0');
  const [itemSku, setItemSku] = useState('');
  const [itemBarcode, setItemBarcode] = useState('');
  const [itemHsn, setItemHsn] = useState('');

  // --- Tab 2: Manual Party (Customer / Supplier) ---
  const [partyName, setPartyName] = useState('');
  const [partyType, setPartyType] = useState<PartyType>('customer');
  const [partyPhone, setPartyPhone] = useState('');
  const [partyOpeningBalance, setPartyOpeningBalance] = useState('');
  const [partyGstin, setPartyGstin] = useState('');
  const [partyState, setPartyState] = useState(business.stateCode || 'Gujarat (24)');
  const [partyAddress, setPartyAddress] = useState('');

  // --- Tab 3: Manual Sale / Cash Entry ---
  const todayIso = new Date().toISOString().slice(0, 10);
  const [saleDate, setSaleDate] = useState(todayIso);
  const [salePartyName, setSalePartyName] = useState('');
  const [saleItemName, setSaleItemName] = useState('');
  const [saleQty, setSaleQty] = useState('1');
  const [saleRate, setSaleRate] = useState('');
  const [saleGstRate, setSaleGstRate] = useState(business.gstVerified ? '18' : '0');
  const [saleStatus, setSaleStatus] = useState<InvoiceStatus>('paid');
  const [salePaidAmount, setSalePaidAmount] = useState('');
  const [salePaymentMode, setSalePaymentMode] = useState<PaymentMode>('upi');
  const [saleNotes, setSaleNotes] = useState('');

  useEffect(() => {
    if (isOpen) {
      setActiveTab(initialTab);
      setError('');
      setSavedNotice('');
    }
  }, [isOpen, initialTab]);

  if (!isOpen) return null;

  const flashNotice = (msg: string) => {
    setSavedNotice(msg);
    setTimeout(() => setSavedNotice(''), 3200);
  };

  // Live preview math for Tab 3
  const parsedQty = Math.max(0.01, Number(saleQty) || 0);
  const parsedRate = Math.max(0, Number(saleRate) || 0);
  const effectiveSaleGst = business.gstVerified ? Number(saleGstRate) || 0 : 0;
  const saleTotalsPreview = calculateInvoiceTotals(
    [
      {
        itemId: 'manual-preview',
        name: saleItemName.trim() || 'Manual Item',
        barcode: '',
        hsnCode: '',
        qty: parsedQty,
        unit: 'PCS',
        rate: parsedRate,
        discountPct: 0,
        gstRate: effectiveSaleGst,
      },
    ],
    false
  );

  const handleSaveItem = (e: React.FormEvent, keepOpen: boolean) => {
    e.preventDefault();
    setError('');
    if (!itemName.trim()) {
      setError('Enter a product or item name.');
      return;
    }
    const salePrice = Number(itemSalePrice);
    if (!Number.isFinite(salePrice) || salePrice < 0) {
      setError('Enter a valid selling price (₹).');
      return;
    }
    const purchasePrice = Number(itemPurchasePrice);
    const resolvedPurchase =
      itemPurchasePrice.trim() && Number.isFinite(purchasePrice) && purchasePrice >= 0
        ? purchasePrice
        : Number((salePrice * 0.78).toFixed(2));
    const stockQty = Math.max(0, Number(itemStockQty) || 0);
    const lowStockAlert = Math.max(0, Number(itemLowAlert) || 5);
    const skuCode =
      itemSku.trim() ||
      `SKU-${Math.floor(1000 + Math.random() * 9000)}`;
    const barcodeValue = itemBarcode.trim() || generateValidEan13();

    const newItem: InventoryItem = {
      id: `item-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      ownerId: business.ownerId,
      name: itemName.trim(),
      sku: skuCode.toUpperCase(),
      barcode: barcodeValue,
      hsnCode: itemHsn.trim() || '9999',
      category: itemCategory.trim() || 'General',
      unit: itemUnit,
      salePrice,
      purchasePrice: resolvedPurchase,
      mrp: Math.max(salePrice, resolvedPurchase),
      gstRate: business.gstVerified ? Number(itemGstRate) || 0 : 0,
      stockQty,
      lowStockAlert,
    };

    onAddItem(newItem);
    setItemName('');
    setItemSalePrice('');
    setItemPurchasePrice('');
    setItemStockQty('10');
    setItemSku('');
    setItemBarcode('');
    setItemHsn('');

    if (keepOpen) {
      flashNotice(`Added "${newItem.name}" (${newItem.stockQty} ${newItem.unit}) to Stock.`);
    } else {
      onClose();
    }
  };

  const handleSaveParty = (e: React.FormEvent, keepOpen: boolean) => {
    e.preventDefault();
    setError('');
    if (!partyName.trim()) {
      setError('Enter the customer or supplier name.');
      return;
    }
    const rawBal = Math.max(0, Number(partyOpeningBalance) || 0);
    const signedBalance = partyType === 'supplier' ? -rawBal : rawBal;

    const newParty: Party = {
      id: `party-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      ownerId: business.ownerId,
      name: partyName.trim(),
      type: partyType,
      phone: partyPhone.trim(),
      gstin: partyGstin.trim().toUpperCase(),
      address: partyAddress.trim(),
      stateCode: partyState,
      balance: signedBalance,
    };

    onAddParty(newParty);
    setPartyName('');
    setPartyPhone('');
    setPartyOpeningBalance('');
    setPartyGstin('');
    setPartyAddress('');

    if (keepOpen) {
      flashNotice(
        `Saved ${newParty.type} "${newParty.name}"${rawBal > 0 ? ` (${formatINR(rawBal)})` : ''}.`
      );
    } else {
      onClose();
    }
  };

  const handleSaveManualSale = (e: React.FormEvent, keepOpen: boolean) => {
    e.preventDefault();
    setError('');
    if (!saleItemName.trim()) {
      setError('Enter the item or service sold.');
      return;
    }
    if (!Number.isFinite(parsedRate) || parsedRate <= 0) {
      setError('Enter a valid rate greater than ₹0.');
      return;
    }

    const partyLabel = salePartyName.trim() || 'Walk-in Cash Customer';
    const matchedParty = parties.find(
      (p) => p.name.trim().toLowerCase() === partyLabel.toLowerCase()
    );
    const isInterState =
      Boolean(matchedParty?.stateCode) && matchedParty?.stateCode !== business.stateCode;

    const calc = calculateInvoiceTotals(
      [
        {
          itemId: `manual-${Date.now()}`,
          name: saleItemName.trim(),
          barcode: '',
          hsnCode: '',
          qty: parsedQty,
          unit: 'PCS',
          rate: parsedRate,
          discountPct: 0,
          gstRate: effectiveSaleGst,
        },
      ],
      isInterState
    );

    const grandTotal = calc.grandTotal;
    let paidAmt = grandTotal;
    if (saleStatus === 'unpaid') {
      paidAmt = 0;
    } else if (saleStatus === 'partial') {
      const enteredPaid = Number(salePaidAmount) || 0;
      paidAmt = Math.min(grandTotal, Math.max(0, enteredPaid));
    }
    const balanceDue = Number(Math.max(0, grandTotal - paidAmt).toFixed(2));
    const resolvedStatus: InvoiceStatus =
      balanceDue <= 0 ? 'paid' : paidAmt > 0 ? 'partial' : 'unpaid';

    const nextNumber = `INV-${new Date().getFullYear()}-${String(invoiceCount + 1).padStart(4, '0')}`;
    const invoice: Invoice = {
      id: `inv-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      ownerId: business.ownerId,
      invoiceNumber: nextNumber,
      invoiceType: 'tax_invoice',
      partyId: matchedParty?.id || `walkin-${Date.now()}`,
      partyName: matchedParty?.name || partyLabel,
      partyGstin: matchedParty?.gstin || '',
      placeOfSupply: matchedParty?.stateCode || business.stateCode,
      isInterState,
      date: saleDate || todayIso,
      status: resolvedStatus,
      paymentMode: saleStatus === 'unpaid' ? 'credit' : salePaymentMode,
      items: calc.items,
      subtotal: calc.subtotal,
      totalTax: calc.totalTax,
      cgst: calc.cgst,
      sgst: calc.sgst,
      igst: calc.igst,
      discount: 0,
      roundOff: calc.roundOff,
      grandTotal,
      paidAmount: paidAmt,
      balanceDue,
      notes: saleNotes.trim() || 'Manual counter entry',
    };

    onCreateInvoice(invoice);
    setSalePartyName('');
    setSaleItemName('');
    setSaleQty('1');
    setSaleRate('');
    setSalePaidAmount('');
    setSaleNotes('');

    if (keepOpen) {
      flashNotice(`Recorded ${invoice.invoiceNumber} for ${formatINR(invoice.grandTotal)}.`);
    } else {
      onClose();
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-[#14152E]/60 backdrop-blur-[2px] flex items-center justify-center p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="quick-manual-data-title"
      data-testid="quick-manual-data-modal"
    >
      <div className="bg-white border border-[#E6E8F0] rounded-2xl w-full max-w-xl shadow-2xl overflow-hidden my-auto billora-modal-enter">
        {/* Header */}
        <div className="px-5 py-4 bg-[#14152E] text-white flex items-center justify-between gap-3">
          <div>
            <h2 id="quick-manual-data-title" className="text-base font-extrabold tracking-tight">
              Add Shop Data Manually
            </h2>
            <p className="text-xs text-indigo-200 mt-0.5">
              Enter products, customer/supplier khata balances, or manual sales bills anytime.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close manual data modal"
            className="p-1.5 rounded-lg text-indigo-200 hover:text-white hover:bg-white/10 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* 3 Clean Tabs */}
        <div className="px-5 pt-4 pb-3 border-b border-[#ECEEF5] bg-[#F8F9FD]">
          <div className="grid grid-cols-3 gap-2">
            <button
              type="button"
              data-testid="manual-tab-item"
              onClick={() => {
                setActiveTab('item');
                setError('');
              }}
              className={`flex items-center justify-center gap-1.5 py-2 px-2.5 rounded-xl text-xs font-bold border transition-colors ${
                activeTab === 'item'
                  ? 'bg-[#5643E8] text-white border-[#5643E8] shadow-xs'
                  : 'bg-white text-slate-700 border-[#E6E8F0] hover:border-[#5643E8] hover:text-[#5643E8]'
              }`}
            >
              <Boxes className="w-3.5 h-3.5 shrink-0" />
              <span>Add Product</span>
            </button>

            <button
              type="button"
              data-testid="manual-tab-party"
              onClick={() => {
                setActiveTab('party');
                setError('');
              }}
              className={`flex items-center justify-center gap-1.5 py-2 px-2.5 rounded-xl text-xs font-bold border transition-colors ${
                activeTab === 'party'
                  ? 'bg-[#5643E8] text-white border-[#5643E8] shadow-xs'
                  : 'bg-white text-slate-700 border-[#E6E8F0] hover:border-[#5643E8] hover:text-[#5643E8]'
              }`}
            >
              <Users className="w-3.5 h-3.5 shrink-0" />
              <span>Add Party</span>
            </button>

            <button
              type="button"
              data-testid="manual-tab-sale"
              onClick={() => {
                setActiveTab('sale');
                setError('');
              }}
              className={`flex items-center justify-center gap-1.5 py-2 px-2.5 rounded-xl text-xs font-bold border transition-colors ${
                activeTab === 'sale'
                  ? 'bg-[#5643E8] text-white border-[#5643E8] shadow-xs'
                  : 'bg-white text-slate-700 border-[#E6E8F0] hover:border-[#5643E8] hover:text-[#5643E8]'
              }`}
            >
              <FilePlus2 className="w-3.5 h-3.5 shrink-0" />
              <span>Manual Sale</span>
            </button>
          </div>
        </div>

        {/* Inline feedback */}
        <div className="px-5 pt-4 space-y-2">
          {savedNotice && (
            <div
              data-testid="manual-saved-notice"
              className="flex items-center gap-2 px-3 py-2 rounded-lg bg-emerald-50 border border-emerald-200 text-xs font-semibold text-emerald-800"
            >
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              <span>{savedNotice}</span>
            </div>
          )}
          {error && (
            <div className="px-3 py-2 rounded-lg bg-red-50 border border-red-200 text-xs font-semibold text-red-700">
              {error}
            </div>
          )}
        </div>

        {/* TAB 1: ADD PRODUCT / STOCK */}
        {activeTab === 'item' && (
          <form onSubmit={(e) => handleSaveItem(e, false)} className="p-5 pt-3 space-y-3.5">
            <div>
              <label htmlFor="manual-item-name" className="block text-xs font-semibold text-slate-700 mb-1">
                Product / Item Name *
              </label>
              <input
                id="manual-item-name"
                type="text"
                required
                value={itemName}
                onChange={(e) => setItemName(e.target.value)}
                placeholder="e.g. Basmati Rice 5kg, Wireless Mouse, Paracetamol 500mg"
                className="w-full px-3 py-2 text-sm border border-[#E6E8F0] rounded-lg focus:outline-none focus:border-[#5643E8]"
              />
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              <div>
                <label htmlFor="manual-item-sale" className="block text-xs font-semibold text-slate-700 mb-1">
                  Selling Price (₹) *
                </label>
                <input
                  id="manual-item-sale"
                  type="number"
                  min={0}
                  step="0.01"
                  required
                  value={itemSalePrice}
                  onChange={(e) => setItemSalePrice(e.target.value)}
                  placeholder="450"
                  className="w-full px-3 py-2 text-sm font-mono border border-[#E6E8F0] rounded-lg focus:outline-none focus:border-[#5643E8]"
                />
              </div>
              <div>
                <label htmlFor="manual-item-purchase" className="block text-xs font-semibold text-slate-700 mb-1">
                  Purchase Cost (₹)
                </label>
                <input
                  id="manual-item-purchase"
                  type="number"
                  min={0}
                  step="0.01"
                  value={itemPurchasePrice}
                  onChange={(e) => setItemPurchasePrice(e.target.value)}
                  placeholder="340"
                  className="w-full px-3 py-2 text-sm font-mono border border-[#E6E8F0] rounded-lg focus:outline-none focus:border-[#5643E8]"
                />
              </div>
              <div className="col-span-2 sm:col-span-1">
                <label htmlFor="manual-item-stock" className="block text-xs font-semibold text-slate-700 mb-1">
                  Opening Stock
                </label>
                <input
                  id="manual-item-stock"
                  type="number"
                  min={0}
                  value={itemStockQty}
                  onChange={(e) => setItemStockQty(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono border border-[#E6E8F0] rounded-lg focus:outline-none focus:border-[#5643E8]"
                />
              </div>
            </div>

            <div className="grid grid-cols-3 gap-3">
              <div>
                <label htmlFor="manual-item-unit" className="block text-xs font-semibold text-slate-700 mb-1">
                  Unit
                </label>
                <select
                  id="manual-item-unit"
                  value={itemUnit}
                  onChange={(e) => setItemUnit(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-[#E6E8F0] rounded-lg bg-white focus:outline-none focus:border-[#5643E8]"
                >
                  {ITEM_UNITS.map((u) => (
                    <option key={u} value={u}>
                      {u}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="manual-item-category" className="block text-xs font-semibold text-slate-700 mb-1">
                  Category
                </label>
                <input
                  id="manual-item-category"
                  type="text"
                  value={itemCategory}
                  onChange={(e) => setItemCategory(e.target.value)}
                  placeholder="Grocery / Electronics"
                  className="w-full px-3 py-2 text-sm border border-[#E6E8F0] rounded-lg focus:outline-none focus:border-[#5643E8]"
                />
              </div>
              <div>
                <label htmlFor="manual-item-gst" className="block text-xs font-semibold text-slate-700 mb-1">
                  GST %
                </label>
                <select
                  id="manual-item-gst"
                  value={business.gstVerified ? itemGstRate : '0'}
                  disabled={!business.gstVerified}
                  onChange={(e) => setItemGstRate(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono border border-[#E6E8F0] rounded-lg bg-white disabled:bg-slate-50 disabled:text-slate-400"
                >
                  <option value="0">0%</option>
                  <option value="5">5%</option>
                  <option value="12">12%</option>
                  <option value="18">18%</option>
                  <option value="28">28%</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-3">
              <div>
                <label htmlFor="manual-item-sku" className="block text-xs font-semibold text-slate-700 mb-1">
                  SKU (Optional)
                </label>
                <input
                  id="manual-item-sku"
                  type="text"
                  value={itemSku}
                  onChange={(e) => setItemSku(e.target.value)}
                  placeholder="Auto"
                  className="w-full px-3 py-2 text-xs font-mono border border-[#E6E8F0] rounded-lg"
                />
              </div>
              <div>
                <label htmlFor="manual-item-barcode" className="block text-xs font-semibold text-slate-700 mb-1">
                  Barcode (Optional)
                </label>
                <input
                  id="manual-item-barcode"
                  type="text"
                  value={itemBarcode}
                  onChange={(e) => setItemBarcode(e.target.value)}
                  placeholder="Auto EAN-13"
                  className="w-full px-3 py-2 text-xs font-mono border border-[#E6E8F0] rounded-lg"
                />
              </div>
              <div>
                <label htmlFor="manual-item-low" className="block text-xs font-semibold text-slate-700 mb-1">
                  Low Stock Alert
                </label>
                <input
                  id="manual-item-low"
                  type="number"
                  min={0}
                  value={itemLowAlert}
                  onChange={(e) => setItemLowAlert(e.target.value)}
                  className="w-full px-3 py-2 text-xs font-mono border border-[#E6E8F0] rounded-lg"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-[#ECEEF5]">
              <button
                type="button"
                onClick={(e) => handleSaveItem(e, true)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold text-[#5643E8] border border-[#DCD6FE] bg-[#F3F1FF] hover:bg-[#E7E2FF] rounded-lg transition-colors"
              >
                <Plus className="w-3.5 h-3.5" />
                Save &amp; Add Another
              </button>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-3.5 py-2 text-xs font-semibold text-slate-600 hover:text-slate-900"
                >
                  Close
                </button>
                <button
                  type="submit"
                  data-testid="manual-save-item-btn"
                  className="px-4 py-2 bg-[#5643E8] hover:bg-[#4C3CCE] text-white text-xs font-bold rounded-lg transition-colors"
                >
                  Save Product
                </button>
              </div>
            </div>
          </form>
        )}

        {/* TAB 2: ADD PARTY (CUSTOMER / SUPPLIER) */}
        {activeTab === 'party' && (
          <form onSubmit={(e) => handleSaveParty(e, false)} className="p-5 pt-3 space-y-3.5">
            <div>
              <label htmlFor="manual-party-name" className="block text-xs font-semibold text-slate-700 mb-1">
                Customer or Supplier Name *
              </label>
              <input
                id="manual-party-name"
                type="text"
                required
                value={partyName}
                onChange={(e) => setPartyName(e.target.value)}
                placeholder="e.g. Patel Hardware Traders"
                className="w-full px-3 py-2 text-sm border border-[#E6E8F0] rounded-lg focus:outline-none focus:border-[#5643E8]"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="manual-party-type" className="block text-xs font-semibold text-slate-700 mb-1">
                  Account Type
                </label>
                <select
                  id="manual-party-type"
                  value={partyType}
                  onChange={(e) => setPartyType(e.target.value as PartyType)}
                  className="w-full px-3 py-2 text-sm border border-[#E6E8F0] rounded-lg bg-white focus:outline-none focus:border-[#5643E8]"
                >
                  <option value="customer">Customer (To Collect)</option>
                  <option value="supplier">Supplier (To Pay)</option>
                </select>
              </div>
              <div>
                <label htmlFor="manual-party-balance" className="block text-xs font-semibold text-slate-700 mb-1">
                  {partyType === 'customer' ? 'Opening To Collect (₹)' : 'Opening To Pay (₹)'}
                </label>
                <input
                  id="manual-party-balance"
                  type="number"
                  min={0}
                  step="0.01"
                  value={partyOpeningBalance}
                  onChange={(e) => setPartyOpeningBalance(e.target.value)}
                  placeholder="0"
                  className="w-full px-3 py-2 text-sm font-mono border border-[#E6E8F0] rounded-lg focus:outline-none focus:border-[#5643E8]"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="manual-party-phone" className="block text-xs font-semibold text-slate-700 mb-1">
                  Mobile / WhatsApp
                </label>
                <input
                  id="manual-party-phone"
                  type="text"
                  value={partyPhone}
                  onChange={(e) => setPartyPhone(e.target.value)}
                  placeholder="+91 98..."
                  className="w-full px-3 py-2 text-sm font-mono border border-[#E6E8F0] rounded-lg focus:outline-none focus:border-[#5643E8]"
                />
              </div>
              <div>
                <label htmlFor="manual-party-state" className="block text-xs font-semibold text-slate-700 mb-1">
                  State / Place of Supply
                </label>
                <select
                  id="manual-party-state"
                  value={partyState}
                  onChange={(e) => setPartyState(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-[#E6E8F0] rounded-lg bg-white focus:outline-none focus:border-[#5643E8]"
                >
                  {INDIAN_STATES.map((st) => (
                    <option key={st} value={st}>
                      {st}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="manual-party-gstin" className="block text-xs font-semibold text-slate-700 mb-1">
                  GSTIN (Optional)
                </label>
                <input
                  id="manual-party-gstin"
                  type="text"
                  value={partyGstin}
                  onChange={(e) => setPartyGstin(e.target.value)}
                  placeholder="24AABCS1429B1Z5"
                  className="w-full px-3 py-2 text-xs font-mono uppercase border border-[#E6E8F0] rounded-lg"
                />
              </div>
              <div>
                <label htmlFor="manual-party-address" className="block text-xs font-semibold text-slate-700 mb-1">
                  Billing Address
                </label>
                <input
                  id="manual-party-address"
                  type="text"
                  value={partyAddress}
                  onChange={(e) => setPartyAddress(e.target.value)}
                  placeholder="Market Road, City"
                  className="w-full px-3 py-2 text-xs border border-[#E6E8F0] rounded-lg"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-[#ECEEF5]">
              <button
                type="button"
                onClick={(e) => handleSaveParty(e, true)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold text-[#5643E8] border border-[#DCD6FE] bg-[#F3F1FF] hover:bg-[#E7E2FF] rounded-lg transition-colors"
              >
                <Plus className="w-3.5 h-3.5" />
                Save &amp; Add Another
              </button>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-3.5 py-2 text-xs font-semibold text-slate-600 hover:text-slate-900"
                >
                  Close
                </button>
                <button
                  type="submit"
                  data-testid="manual-save-party-btn"
                  className="px-4 py-2 bg-[#5643E8] hover:bg-[#4C3CCE] text-white text-xs font-bold rounded-lg transition-colors"
                >
                  Save Party
                </button>
              </div>
            </div>
          </form>
        )}

        {/* TAB 3: MANUAL SALE / CASH BILL ENTRY */}
        {activeTab === 'sale' && (
          <form onSubmit={(e) => handleSaveManualSale(e, false)} className="p-5 pt-3 space-y-3.5">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="manual-sale-party" className="block text-xs font-semibold text-slate-700 mb-1">
                  Customer / Party Name
                </label>
                <input
                  id="manual-sale-party"
                  list="billora-manual-party-list"
                  type="text"
                  value={salePartyName}
                  onChange={(e) => setSalePartyName(e.target.value)}
                  placeholder="Walk-in Cash Customer"
                  className="w-full px-3 py-2 text-sm border border-[#E6E8F0] rounded-lg focus:outline-none focus:border-[#5643E8]"
                />
                <datalist id="billora-manual-party-list">
                  {parties.map((p) => (
                    <option key={p.id} value={p.name} />
                  ))}
                </datalist>
              </div>
              <div>
                <label htmlFor="manual-sale-date" className="block text-xs font-semibold text-slate-700 mb-1">
                  Bill Date
                </label>
                <input
                  id="manual-sale-date"
                  type="date"
                  value={saleDate}
                  onChange={(e) => setSaleDate(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono border border-[#E6E8F0] rounded-lg focus:outline-none focus:border-[#5643E8]"
                />
              </div>
            </div>

            <div>
              <label htmlFor="manual-sale-item" className="block text-xs font-semibold text-slate-700 mb-1">
                Item / Particulars *
              </label>
              <input
                id="manual-sale-item"
                type="text"
                required
                value={saleItemName}
                onChange={(e) => setSaleItemName(e.target.value)}
                placeholder="e.g. Counter Grocery Bill, LED Bulb Pack, Repair Service"
                className="w-full px-3 py-2 text-sm border border-[#E6E8F0] rounded-lg focus:outline-none focus:border-[#5643E8]"
              />
            </div>

            <div className="grid grid-cols-3 gap-3">
              <div>
                <label htmlFor="manual-sale-qty" className="block text-xs font-semibold text-slate-700 mb-1">
                  Quantity
                </label>
                <input
                  id="manual-sale-qty"
                  type="number"
                  min={1}
                  step="0.01"
                  required
                  value={saleQty}
                  onChange={(e) => setSaleQty(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono border border-[#E6E8F0] rounded-lg focus:outline-none focus:border-[#5643E8]"
                />
              </div>
              <div>
                <label htmlFor="manual-sale-rate" className="block text-xs font-semibold text-slate-700 mb-1">
                  Rate per Unit (₹) *
                </label>
                <input
                  id="manual-sale-rate"
                  type="number"
                  min={1}
                  step="0.01"
                  required
                  value={saleRate}
                  onChange={(e) => setSaleRate(e.target.value)}
                  placeholder="1200"
                  className="w-full px-3 py-2 text-sm font-mono border border-[#E6E8F0] rounded-lg focus:outline-none focus:border-[#5643E8]"
                />
              </div>
              <div>
                <label htmlFor="manual-sale-gst" className="block text-xs font-semibold text-slate-700 mb-1">
                  GST %
                </label>
                <select
                  id="manual-sale-gst"
                  value={business.gstVerified ? saleGstRate : '0'}
                  disabled={!business.gstVerified}
                  onChange={(e) => setSaleGstRate(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono border border-[#E6E8F0] rounded-lg bg-white disabled:bg-slate-50 disabled:text-slate-400"
                >
                  <option value="0">0% (Raw)</option>
                  <option value="5">5%</option>
                  <option value="12">12%</option>
                  <option value="18">18%</option>
                  <option value="28">28%</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              <div>
                <label htmlFor="manual-sale-status" className="block text-xs font-semibold text-slate-700 mb-1">
                  Payment Status
                </label>
                <select
                  id="manual-sale-status"
                  value={saleStatus}
                  onChange={(e) => setSaleStatus(e.target.value as InvoiceStatus)}
                  className="w-full px-3 py-2 text-sm border border-[#E6E8F0] rounded-lg bg-white"
                >
                  <option value="paid">Paid (Full)</option>
                  <option value="partial">Partial Payment</option>
                  <option value="unpaid">Unpaid (Credit)</option>
                </select>
              </div>

              <div>
                <label htmlFor="manual-sale-mode" className="block text-xs font-semibold text-slate-700 mb-1">
                  Payment Mode
                </label>
                <select
                  id="manual-sale-mode"
                  value={salePaymentMode}
                  onChange={(e) => setSalePaymentMode(e.target.value as PaymentMode)}
                  className="w-full px-3 py-2 text-sm border border-[#E6E8F0] rounded-lg bg-white"
                >
                  <option value="upi">UPI / QR</option>
                  <option value="cash">Cash</option>
                  <option value="card">Card / Bank</option>
                  <option value="credit">Credit (Khata)</option>
                </select>
              </div>

              {saleStatus === 'partial' && (
                <div className="col-span-2 sm:col-span-1">
                  <label htmlFor="manual-sale-paid" className="block text-xs font-semibold text-slate-700 mb-1">
                    Received Now (₹)
                  </label>
                  <input
                    id="manual-sale-paid"
                    type="number"
                    min={0}
                    step="0.01"
                    value={salePaidAmount}
                    onChange={(e) => setSalePaidAmount(e.target.value)}
                    placeholder="500"
                    className="w-full px-3 py-2 text-sm font-mono border border-[#E6E8F0] rounded-lg"
                  />
                </div>
              )}
            </div>

            {/* Live Total Strip */}
            <div className="rounded-xl bg-[#F3F1FF] border border-[#DCD6FE] px-4 py-2.5 flex items-center justify-between">
              <span className="text-xs font-semibold text-[#4C3CCE]">
                Calculated Bill Total {effectiveSaleGst > 0 ? `(incl. ${effectiveSaleGst}% GST)` : '(Non-GST / Raw)'}
              </span>
              <span className="text-base font-extrabold font-mono text-[#17182B] tabular-nums">
                {formatINR(saleTotalsPreview.grandTotal)}
              </span>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-[#ECEEF5]">
              <button
                type="button"
                onClick={(e) => handleSaveManualSale(e, true)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold text-[#5643E8] border border-[#DCD6FE] bg-[#F3F1FF] hover:bg-[#E7E2FF] rounded-lg transition-colors"
              >
                <Plus className="w-3.5 h-3.5" />
                Save &amp; Add Another
              </button>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-3.5 py-2 text-xs font-semibold text-slate-600 hover:text-slate-900"
                >
                  Close
                </button>
                <button
                  type="submit"
                  data-testid="manual-save-sale-btn"
                  className="px-4 py-2 bg-[#EF6820] hover:bg-[#D95914] text-white text-xs font-bold rounded-lg transition-colors"
                >
                  Save Sales Entry
                </button>
              </div>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}

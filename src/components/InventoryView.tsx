import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDownUp,
  Barcode,
  Download,
  History,
  Lock,
  Pencil,
  Plus,
  Printer,
  QrCode,
  RefreshCw,
  ScanBarcode,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import type {
  BusinessProfile,
  InventoryItem,
  PaidPlanId,
  StockAdjustmentLog,
} from '../types/borebill';
import {
  findItemByBarcode,
  formatINR,
  generateEan13Barcode,
  hasPlanAccess,
  toCsv,
} from '../utils/billing';
import { matchQrToInventory, parseScannedQrPayload } from '../utils/qrScanner';
import type { ConnectedScannerInfo } from '../utils/scanner';
import { BarcodeSvg } from './BarcodeSvg';
import { ScanQrToStockModal } from './ScanQrToStockModal';

interface InventoryViewProps {
  business: BusinessProfile;
  items: InventoryItem[];
  stockLogs: StockAdjustmentLog[];
  connectedScanner?: ConnectedScannerInfo | null;
  lastHardwareScan?: { code: string; seq: number } | null;
  onOpenScannerConnect?: () => void;
  onAddItem: (item: InventoryItem) => void;
  onEditItem: (item: InventoryItem) => void;
  onUpdateStock: (
    itemId: string,
    newQty: number,
    reason?: StockAdjustmentLog['reason']
  ) => void;
  onDeleteItem: (itemId: string) => void;
  onLabelPrinted?: (copies: number) => void;
  onRequirePaidPlan: (planId: PaidPlanId, reason: string) => void;
}

export function InventoryView({
  business,
  items,
  stockLogs,
  connectedScanner,
  lastHardwareScan,
  onOpenScannerConnect,
  onAddItem,
  onEditItem,
  onUpdateStock,
  onDeleteItem,
  onLabelPrinted,
  onRequirePaidPlan,
}: InventoryViewProps) {
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [stockFilter, setStockFilter] = useState<'all' | 'low' | 'out'>('all');
  const [activeTab, setActiveTab] = useState<'catalog' | 'ledger'>('catalog');
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [scanQrStockOpen, setScanQrStockOpen] = useState(false);
  const [editingItemId, setEditingItemId] = useState<string | null>(null);
  const [labelItem, setLabelItem] = useState<InventoryItem | null>(null);
  const [labelCopies, setLabelCopies] = useState(6);
  const [labelSize, setLabelSize] = useState<'50x25' | '38x25' | 'a4'>('50x25');

  // Stock In/Out Adjustment Modal
  const [adjustItem, setAdjustItem] = useState<InventoryItem | null>(null);
  const [adjustMode, setAdjustMode] = useState<'in' | 'out'>('in');
  const [adjustQty, setAdjustQty] = useState('10');
  const [adjustReason, setAdjustReason] = useState<StockAdjustmentLog['reason']>('Purchase In');

  // Scan-to-restock quick bar
  const [restockBarcode, setRestockBarcode] = useState('');
  const [restockMsg, setRestockMsg] = useState('');

  // Add item form state
  const [name, setName] = useState('');
  const [sku, setSku] = useState('');
  const [barcode, setBarcode] = useState(() => generateEan13Barcode());
  const [qrCode, setQrCode] = useState('');
  const [hsnCode, setHsnCode] = useState('1006');
  const [category, setCategory] = useState('General');
  const [unit, setUnit] = useState('PCS');
  const [salePrice, setSalePrice] = useState('');
  const [purchasePrice, setPurchasePrice] = useState('');
  const [mrp, setMrp] = useState('');
  const [gstRate, setGstRate] = useState(5);
  const [stockQty, setStockQty] = useState('20');
  const [lowStockAlert, setLowStockAlert] = useState('5');
  const [batchNo, setBatchNo] = useState('');
  const [expiryDate, setExpiryDate] = useState('');
  const [formError, setFormError] = useState('');

  const metrics = useMemo(() => {
    const totalUnits = items.reduce((s, i) => s + i.stockQty, 0);
    const stockCostValue = items.reduce((s, i) => s + i.purchasePrice * i.stockQty, 0);
    const retailValue = items.reduce((s, i) => s + i.salePrice * i.stockQty, 0);
    const lowStockCount = items.filter((i) => i.stockQty > 0 && i.stockQty <= i.lowStockAlert).length;
    const outOfStockCount = items.filter((i) => i.stockQty <= 0).length;
    return { totalUnits, stockCostValue, retailValue, lowStockCount, outOfStockCount };
  }, [items]);

  const categories = useMemo(
    () => Array.from(new Set(items.map((i) => i.category))).sort(),
    [items]
  );

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((item) => {
      if (categoryFilter !== 'all' && item.category !== categoryFilter) return false;
      if (stockFilter === 'low' && !(item.stockQty <= item.lowStockAlert)) return false;
      if (stockFilter === 'out' && item.stockQty > 0) return false;
      if (!q) return true;
      return (
        item.name.toLowerCase().includes(q) ||
        item.barcode.toLowerCase().includes(q) ||
        (item.qrCode || '').toLowerCase().includes(q) ||
        item.sku.toLowerCase().includes(q) ||
        item.hsnCode.toLowerCase().includes(q)
      );
    });
  }, [items, search, categoryFilter, stockFilter]);

  const locateBarcode = (rawCode: string) => {
    const cleaned = rawCode.trim();
    if (!cleaned) return;
    const parsedQr = parseScannedQrPayload(cleaned);
    const match = findItemByBarcode(items, cleaned) || matchQrToInventory(parsedQr, items);
    if (match) {
      setAdjustItem(match);
      setAdjustMode('in');
      setAdjustQty('10');
      setAdjustReason('Purchase In');
      setRestockMsg(`Located "${match.name}" — ready to adjust stock.`);
      setRestockBarcode('');
    } else {
      setEditingItemId(null);
      setName('');
      setQrCode(cleaned);
      setBarcode(
        parsedQr.barcode ||
          (/^[A-Za-z0-9-]{4,32}$/.test(cleaned) ? cleaned : generateEan13Barcode())
      );
      setAddModalOpen(true);
      setRestockMsg(`New QR / barcode "${cleaned}" linked — give it a Product Name to save in Stock.`);
      setRestockBarcode('');
    }
  };

  const handleScanToLocate = (e: React.FormEvent) => {
    e.preventDefault();
    locateBarcode(restockBarcode);
  };

  const lastSeqRef = useRef<number>(0);
  useEffect(() => {
    if (scanQrStockOpen) return;
    if (!lastHardwareScan || lastHardwareScan.seq === lastSeqRef.current) return;
    lastSeqRef.current = lastHardwareScan.seq;
    locateBarcode(lastHardwareScan.code);
  }, [lastHardwareScan, scanQrStockOpen]);

  const handleApplyAdjustment = (e: React.FormEvent) => {
    e.preventDefault();
    if (!adjustItem) return;
    const delta = Math.max(1, Number(adjustQty) || 0);
    const nextQty =
      adjustMode === 'in'
        ? adjustItem.stockQty + delta
        : Math.max(0, adjustItem.stockQty - delta);
    onUpdateStock(adjustItem.id, nextQty, adjustReason);
    setAdjustItem(null);
  };

  const openAddItemModal = () => {
    setEditingItemId(null);
    setName('');
    setSku('');
    setBarcode(generateEan13Barcode());
    setQrCode('');
    setHsnCode('1006');
    setCategory('General');
    setUnit('PCS');
    setSalePrice('');
    setPurchasePrice('');
    setMrp('');
    setGstRate(5);
    setStockQty('20');
    setLowStockAlert('5');
    setBatchNo('');
    setExpiryDate('');
    setFormError('');
    setAddModalOpen(true);
  };

  const openEditItemModal = (item: InventoryItem) => {
    setEditingItemId(item.id);
    setName(item.name);
    setSku(item.sku);
    setBarcode(item.barcode);
    setQrCode(item.qrCode || '');
    setHsnCode(item.hsnCode);
    setCategory(item.category);
    setUnit(item.unit);
    setSalePrice(String(item.salePrice));
    setPurchasePrice(String(item.purchasePrice));
    setMrp(String(item.mrp));
    setGstRate(item.gstRate);
    setStockQty(String(item.stockQty));
    setLowStockAlert(String(item.lowStockAlert));
    setBatchNo(item.batchNo || '');
    setExpiryDate(item.expiryDate || '');
    setFormError('');
    setAddModalOpen(true);
  };

  const handleCreateItem = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    if (!name.trim()) {
      setFormError('Item name is required.');
      return;
    }
    if (!barcode.trim() && !qrCode.trim()) {
      setFormError('Barcode or linked QR code is required.');
      return;
    }
    const sale = Number(salePrice);
    const purchase = Number(purchasePrice || sale * 0.8);
    if (!Number.isFinite(sale) || sale <= 0) {
      setFormError('Sale price must be greater than ₹0.');
      return;
    }

    const cleanBarcode = barcode.trim() || generateEan13Barcode();
    const cleanQr = qrCode.trim();

    const savedItem: InventoryItem = {
      id: editingItemId || `item-${Date.now()}`,
      ownerId: business.ownerId,
      name: name.trim(),
      sku: (sku.trim() || `BB-${Math.floor(1000 + Math.random() * 9000)}`).toUpperCase(),
      barcode: cleanBarcode,
      ...(cleanQr ? { qrCode: cleanQr } : {}),
      hsnCode: hsnCode.trim(),
      category: category.trim() || 'General',
      unit,
      salePrice: sale,
      purchasePrice: Number.isFinite(purchase) && purchase >= 0 ? purchase : 0,
      mrp: Number(mrp) > 0 ? Number(mrp) : sale,
      gstRate,
      stockQty: Math.max(0, Number(stockQty) || 0),
      lowStockAlert: Math.max(0, Number(lowStockAlert) || 5),
      ...(batchNo.trim() ? { batchNo: batchNo.trim() } : {}),
      ...(expiryDate ? { expiryDate } : {}),
    };

    if (editingItemId) {
      onEditItem(savedItem);
    } else {
      onAddItem(savedItem);
    }
    setAddModalOpen(false);
    setEditingItemId(null);
    setName('');
    setSku('');
    setBarcode(generateEan13Barcode());
    setQrCode('');
    setSalePrice('');
    setPurchasePrice('');
    setMrp('');
    setBatchNo('');
    setExpiryDate('');
  };

  const handleExportStockCsv = () => {
    const csv = toCsv(
      ['Item Name', 'SKU', 'Barcode', 'HSN', 'Category', 'Qty', 'Unit', 'Purchase Price', 'Sale Price', 'MRP', 'GST %'],
      items.map((i) => [
        i.name,
        i.sku,
        i.barcode,
        i.hsnCode,
        i.category,
        i.stockQty,
        i.unit,
        i.purchasePrice,
        i.salePrice,
        i.mrp,
        i.gstRate,
      ])
    );
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'billora-inventory-stock.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  const canPrintBulkLabels = hasPlanAccess(business.activePlan, 'starter');

  return (
    <div className="space-y-5">
      {/* 4-Column Stock Inventory KPI Strip */}
      <div className="bg-white border border-slate-200 rounded-xl grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-slate-200">
        <div className="p-4">
          <p className="text-xs text-slate-500">Total Active SKUs</p>
          <p className="text-xl font-bold font-mono tabular-nums text-slate-900 mt-1">
            {items.length} items
          </p>
          <p className="text-[11px] text-slate-500 mt-0.5">{metrics.totalUnits} total units in godown</p>
        </div>
        <div className="p-4">
          <p className="text-xs text-slate-500">Stock Cost Valuation</p>
          <p className="text-xl font-bold font-mono tabular-nums text-slate-900 mt-1">
            {formatINR(metrics.stockCostValue)}
          </p>
          <p className="text-[11px] text-slate-500 mt-0.5">At purchase rate</p>
        </div>
        <div className="p-4">
          <p className="text-xs text-slate-500">Retail Stock Value</p>
          <p className="text-xl font-bold font-mono tabular-nums text-emerald-700 mt-1">
            {formatINR(metrics.retailValue)}
          </p>
          <p className="text-[11px] text-slate-500 mt-0.5">
            Est. margin {formatINR(metrics.retailValue - metrics.stockCostValue, false)}
          </p>
        </div>
        <div className="p-4">
          <p className="text-xs text-slate-500">Reorder &amp; Stock Alerts</p>
          <p className="text-xl font-bold font-mono tabular-nums text-amber-700 mt-1">
            {metrics.lowStockCount} low · {metrics.outOfStockCount} out
          </p>
          <p className="text-[11px] text-slate-500 mt-0.5">Auto-updated after every POS bill</p>
        </div>
      </div>

      {/* Scan-to-Restock / Quick Barcode Lookup Strip */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
        <form onSubmit={handleScanToLocate} className="flex items-center gap-2 flex-1 min-w-[260px]">
          <div className="relative flex-1 max-w-md">
            <ScanBarcode className="w-4 h-4 text-[#1C92F1] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={restockBarcode}
              onChange={(e) => setRestockBarcode(e.target.value)}
              placeholder="Scan barcode to Stock-In / Adjust, or register new barcode..."
              aria-label="Scan barcode for stock adjustment or quick registration"
              className="w-full pl-9 pr-3 py-2 text-xs font-mono border border-slate-300 rounded-lg focus:outline-none focus:border-[#1C92F1]"
            />
          </div>
          <button
            type="submit"
            className="px-3.5 py-2 bg-[#0B3A66] text-white text-xs font-semibold rounded-lg hover:bg-[#1C92F1] transition-colors whitespace-nowrap"
          >
            Scan Stock-In
          </button>
          {onOpenScannerConnect && (
            <button
              type="button"
              onClick={onOpenScannerConnect}
              className={`inline-flex items-center gap-1.5 px-3 py-2 border rounded-lg text-xs font-semibold whitespace-nowrap ${
                connectedScanner
                  ? 'border-emerald-300 bg-emerald-50 text-emerald-800'
                  : 'border-slate-200 text-slate-700 hover:border-[#1C92F1] hover:text-[#1C92F1]'
              }`}
            >
              <ScanBarcode className="w-3.5 h-3.5" />
              {connectedScanner ? 'Scanner Active' : 'Connect Scanner'}
            </button>
          )}
        </form>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-0.5 p-1 bg-slate-100 rounded-lg">
            <button
              type="button"
              onClick={() => setActiveTab('catalog')}
              className={`px-3 py-1 text-xs font-semibold rounded-md ${
                activeTab === 'catalog' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
              }`}
            >
              Item Catalog
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('ledger')}
              className={`inline-flex items-center gap-1 px-3 py-1 text-xs font-semibold rounded-md ${
                activeTab === 'ledger' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
              }`}
            >
              <History className="w-3.5 h-3.5" />
              Stock Ledger ({stockLogs.length})
            </button>
          </div>
          <button
            type="button"
            onClick={handleExportStockCsv}
            className="inline-flex items-center gap-1.5 px-3 py-2 border border-slate-200 rounded-lg text-xs font-semibold text-slate-700 hover:border-[#1C92F1] hover:text-[#1C92F1]"
          >
            <Download className="w-3.5 h-3.5" />
            CSV
          </button>
          <button
            type="button"
            data-testid="open-scan-qr-stock-btn"
            onClick={() => setScanQrStockOpen(true)}
            className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#5643E8] text-white text-xs font-semibold rounded-lg hover:bg-[#4C3CCE] transition-colors whitespace-nowrap"
          >
            <QrCode className="w-4 h-4" />
            Scan QR to Add Stock
          </button>
          <button
            type="button"
            onClick={openAddItemModal}
            className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#111827] text-white text-xs font-semibold rounded-lg hover:bg-[#374151] transition-colors whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            Add Item &amp; Barcode
          </button>
        </div>
      </div>

      {restockMsg && (
        <p className="text-xs font-medium text-[#0B3A66] bg-[#EFF7FF] border border-[#BCE0FD] rounded-lg px-3.5 py-2">
          {restockMsg}
        </p>
      )}

      {activeTab === 'catalog' ? (
        <>
          {/* Filter Bar */}
          <div className="bg-white border border-slate-200 rounded-xl p-3.5 flex flex-wrap items-center justify-between gap-3">
            <div className="relative flex-1 min-w-[220px] max-w-sm">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search item, EAN-13 barcode, SKU, HSN"
                aria-label="Search inventory items"
                className="w-full pl-9 pr-3 py-1.5 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-[#1C92F1]"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <select
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value)}
                aria-label="Filter by category"
                className="px-3 py-1.5 text-xs border border-slate-200 rounded-lg bg-white"
              >
                <option value="all">All Categories</option>
                {categories.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>

              <div className="flex items-center gap-0.5 p-0.5 bg-slate-100 rounded-lg text-xs">
                {(
                  [
                    ['all', 'All Stock'],
                    ['low', 'Low Stock'],
                    ['out', 'Out of Stock'],
                  ] as const
                ).map(([st, label]) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => setStockFilter(st)}
                    className={`px-2.5 py-1 font-medium rounded-md ${
                      stockFilter === st ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Inventory Table */}
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/70 text-xs text-slate-500">
                    <th className="py-3 px-4 text-left font-medium">Item Name &amp; Category</th>
                    <th className="py-3 px-3 text-left font-medium">Barcode / SKU</th>
                    <th className="py-3 px-3 text-right font-medium">Closing Stock</th>
                    <th className="py-3 px-3 text-right font-medium">Sale / MRP</th>
                    <th className="py-3 px-3 text-right font-medium">Purchase &amp; Margin</th>
                    <th className="py-3 px-3 text-right font-medium">GST</th>
                    <th className="py-3 px-4 text-right font-medium">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredItems.map((item) => {
                    const isLow = item.stockQty <= item.lowStockAlert;
                    const marginPct =
                      item.salePrice > 0
                        ? Math.round(((item.salePrice - item.purchasePrice) / item.salePrice) * 100)
                        : 0;
                    return (
                      <tr key={item.id} className="hover:bg-slate-50/70 transition-colors">
                        <td className="py-3 px-4">
                          <p className="font-semibold text-slate-900">{item.name}</p>
                          <p className="text-xs text-slate-500">
                            {item.category} · HSN {item.hsnCode || '—'}
                            {item.batchNo ? ` · Batch ${item.batchNo}` : ''}
                            {item.expiryDate ? ` · Exp ${item.expiryDate}` : ''}
                          </p>
                        </td>
                        <td className="py-3 px-3 font-mono text-xs">
                          <div className="text-slate-900 font-medium">{item.barcode}</div>
                          <div className="text-slate-500">{item.sku}</div>
                          {item.qrCode && (
                            <div
                              title={item.qrCode}
                              className="inline-flex items-center gap-1 mt-1 px-1.5 py-0.5 rounded bg-[#F3F1FF] text-[#5643E8] text-[10px] font-semibold max-w-[160px] truncate"
                            >
                              <QrCode className="w-2.5 h-2.5 shrink-0" />
                              <span className="truncate">QR: {item.qrCode}</span>
                            </div>
                          )}
                        </td>
                        <td className="py-3 px-3 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            <span
                              className={`font-mono text-xs font-bold tabular-nums ${
                                item.stockQty === 0
                                  ? 'text-red-600'
                                  : isLow
                                    ? 'text-amber-700'
                                    : 'text-slate-900'
                              }`}
                            >
                              {item.stockQty} {item.unit}
                            </span>
                            <button
                              type="button"
                              onClick={() => {
                                setAdjustItem(item);
                                setAdjustMode('in');
                                setAdjustQty('10');
                                setAdjustReason('Purchase In');
                              }}
                              className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold border border-slate-200 rounded-md text-slate-700 hover:border-[#1C92F1] hover:text-[#1C92F1]"
                            >
                              <ArrowDownUp className="w-3 h-3" />
                              In/Out
                            </button>
                          </div>
                        </td>
                        <td className="py-3 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                          <div className="font-semibold text-slate-900">{formatINR(item.salePrice)}</div>
                          {item.mrp > item.salePrice && (
                            <div className="text-[11px] text-slate-400">MRP {formatINR(item.mrp, false)}</div>
                          )}
                        </td>
                        <td className="py-3 px-3 text-right font-mono text-xs tabular-nums whitespace-nowrap">
                          <div className="text-slate-700">{formatINR(item.purchasePrice)}</div>
                          <div className="text-[11px] text-emerald-700 font-semibold">{marginPct}% margin</div>
                        </td>
                        <td className="py-3 px-3 text-right font-mono text-xs tabular-nums text-slate-600">
                          {item.gstRate}%
                        </td>
                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => openEditItemModal(item)}
                              aria-label={`Edit price and stock for ${item.name}`}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 border border-slate-200 bg-white rounded-lg hover:border-[#1C92F1] hover:text-[#1C92F1]"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                              Edit
                            </button>
                            <button
                              type="button"
                              onClick={() => setLabelItem(item)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-[#1C92F1] border border-[#BCE0FD] bg-[#EFF7FF]/60 rounded-lg hover:bg-[#EFF7FF]"
                            >
                              <Barcode className="w-3.5 h-3.5" />
                              Labels
                            </button>
                            <button
                              type="button"
                              aria-label={`Delete ${item.name}`}
                              onClick={() => onDeleteItem(item.id)}
                              className="p-1.5 text-slate-400 hover:text-red-600 rounded-lg"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </>
      ) : (
        /* Stock Movement Audit Ledger */
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200">
            <h3 className="text-sm font-bold text-slate-900">Stock In / Out Audit Ledger</h3>
            <p className="text-xs text-slate-500">
              Every POS barcode sale, purchase restock, and manual stock adjustment is recorded here.
            </p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-500">
                  <th className="py-2.5 px-4 text-left font-medium">Timestamp</th>
                  <th className="py-2.5 px-3 text-left font-medium">Item &amp; Barcode</th>
                  <th className="py-2.5 px-3 text-left font-medium">Reason</th>
                  <th className="py-2.5 px-3 text-right font-medium">Change</th>
                  <th className="py-2.5 px-4 text-right font-medium">Closing Stock</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {stockLogs.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-8 text-center text-slate-500">
                      No stock adjustments logged yet. Adjust any item or complete a POS bill to record entries.
                    </td>
                  </tr>
                ) : (
                  stockLogs.map((log) => (
                    <tr key={log.id}>
                      <td className="py-2.5 px-4 font-mono text-slate-500">{log.createdAt}</td>
                      <td className="py-2.5 px-3">
                        <div className="font-semibold text-slate-900">{log.itemName}</div>
                        <div className="font-mono text-[11px] text-slate-400">{log.barcode}</div>
                      </td>
                      <td className="py-2.5 px-3 text-slate-700">{log.reason}</td>
                      <td
                        className={`py-2.5 px-3 text-right font-mono font-bold ${
                          log.deltaQty >= 0 ? 'text-emerald-700' : 'text-red-600'
                        }`}
                      >
                        {log.deltaQty >= 0 ? `+${log.deltaQty}` : log.deltaQty}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono font-semibold text-slate-900">
                        {log.resultingQty}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Stock In / Out Modal */}
      {adjustItem && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="stock-adjust-title"
        >
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-sm overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <h2 id="stock-adjust-title" className="text-sm font-bold text-slate-900">
                Adjust Stock — {adjustItem.name}
              </h2>
              <button
                type="button"
                aria-label="Close stock adjustment modal"
                onClick={() => setAdjustItem(null)}
                className="p-1 text-slate-500"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleApplyAdjustment} className="p-5 space-y-3.5 text-xs">
              <p className="text-slate-600">
                Current Stock:{' '}
                <strong className="font-mono text-slate-900">
                  {adjustItem.stockQty} {adjustItem.unit}
                </strong>{' '}
                · Barcode <span className="font-mono">{adjustItem.barcode}</span>
              </p>

              <div className="grid grid-cols-2 gap-1.5 p-1 bg-slate-100 rounded-lg">
                <button
                  type="button"
                  onClick={() => {
                    setAdjustMode('in');
                    setAdjustReason('Purchase In');
                  }}
                  className={`py-1.5 font-semibold rounded-md ${
                    adjustMode === 'in' ? 'bg-emerald-600 text-white' : 'text-slate-600'
                  }`}
                >
                  + Add Stock (In)
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setAdjustMode('out');
                    setAdjustReason('Damage / Shrinkage');
                  }}
                  className={`py-1.5 font-semibold rounded-md ${
                    adjustMode === 'out' ? 'bg-red-600 text-white' : 'text-slate-600'
                  }`}
                >
                  - Reduce Stock (Out)
                </button>
              </div>

              <div>
                <label htmlFor="adjust-qty" className="block font-medium text-slate-700 mb-1">
                  Quantity ({adjustItem.unit})
                </label>
                <input
                  id="adjust-qty"
                  type="number"
                  min={1}
                  required
                  value={adjustQty}
                  onChange={(e) => setAdjustQty(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg"
                />
              </div>

              <div>
                <label htmlFor="adjust-reason" className="block font-medium text-slate-700 mb-1">
                  Movement Reason
                </label>
                <select
                  id="adjust-reason"
                  value={adjustReason}
                  onChange={(e) => setAdjustReason(e.target.value as StockAdjustmentLog['reason'])}
                  className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white"
                >
                  <option value="Purchase In">Purchase In (Supplier Stock)</option>
                  <option value="Manual Audit">Manual Audit Correction</option>
                  <option value="Damage / Shrinkage">Damage / Expired / Return Out</option>
                </select>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setAdjustItem(null)}
                  className="px-3 py-2 font-medium text-slate-600"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 bg-[#1C92F1] text-white font-semibold rounded-lg hover:bg-[#127CD4]"
                >
                  Update Stock
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Add Item Modal */}
      {addModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4 overflow-y-auto"
          role="dialog"
          aria-modal="true"
          aria-labelledby="add-item-title"
        >
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <h2 id="add-item-title" className="text-base font-bold text-slate-900">
                {editingItemId
                  ? 'Edit Item Price, Barcode & Stock'
                  : 'Add New Item & Generate Barcode'}
              </h2>
              <button
                type="button"
                aria-label="Close add item modal"
                onClick={() => setAddModalOpen(false)}
                className="p-1.5 text-slate-500 hover:text-slate-900"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleCreateItem} className="p-5 space-y-4">
              {formError && (
                <p className="text-xs font-medium text-red-600 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
                  {formError}
                </p>
              )}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div className="sm:col-span-2">
                  <label htmlFor="item-name" className="block text-xs font-medium text-slate-700 mb-1">
                    Item Name *
                  </label>
                  <input
                    id="item-name"
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="e.g. Organic Toor Dal 1kg"
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-[#1C92F1]"
                  />
                </div>

                <div>
                  <label htmlFor="item-barcode" className="block text-xs font-medium text-slate-700 mb-1">
                    EAN-13 / Code128 Barcode *
                  </label>
                  <div className="flex gap-1.5">
                    <input
                      id="item-barcode"
                      type="text"
                      required
                      value={barcode}
                      onChange={(e) => setBarcode(e.target.value)}
                      className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg focus:outline-none focus:border-[#1C92F1]"
                    />
                    <button
                      type="button"
                      onClick={() => setBarcode(generateEan13Barcode())}
                      title="Generate EAN-13"
                      className="px-2.5 py-2 border border-slate-200 rounded-lg text-slate-600 hover:text-[#1C92F1] hover:border-[#1C92F1] shrink-0"
                    >
                      <RefreshCw className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                <div>
                  <label htmlFor="item-sku" className="block text-xs font-medium text-slate-700 mb-1">
                    SKU Code
                  </label>
                  <input
                    id="item-sku"
                    type="text"
                    value={sku}
                    onChange={(e) => setSku(e.target.value)}
                    placeholder="Auto-generated if blank"
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg focus:outline-none focus:border-[#1C92F1]"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label htmlFor="item-qrcode" className="block text-xs font-medium text-slate-700 mb-1">
                    Linked Product QR Code (Optional — maps scanned QR to Product Name on bills)
                  </label>
                  <input
                    id="item-qrcode"
                    type="text"
                    value={qrCode}
                    onChange={(e) => setQrCode(e.target.value)}
                    placeholder="Scan or paste unique product QR code"
                    className="w-full px-3 py-2 text-xs font-mono border border-slate-200 rounded-lg focus:outline-none focus:border-[#1C92F1]"
                  />
                </div>

                <div>
                  <label htmlFor="item-sale-price" className="block text-xs font-medium text-slate-700 mb-1">
                    Sale Price (₹) *
                  </label>
                  <input
                    id="item-sale-price"
                    type="number"
                    min={1}
                    step="0.01"
                    required
                    value={salePrice}
                    onChange={(e) => setSalePrice(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg"
                  />
                </div>

                <div>
                  <label htmlFor="item-purchase-price" className="block text-xs font-medium text-slate-700 mb-1">
                    Purchase Price (₹)
                  </label>
                  <input
                    id="item-purchase-price"
                    type="number"
                    min={0}
                    step="0.01"
                    value={purchasePrice}
                    onChange={(e) => setPurchasePrice(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg"
                  />
                </div>

                <div>
                  <label htmlFor="item-mrp" className="block text-xs font-medium text-slate-700 mb-1">
                    MRP (₹)
                  </label>
                  <input
                    id="item-mrp"
                    type="number"
                    min={0}
                    step="0.01"
                    value={mrp}
                    onChange={(e) => setMrp(e.target.value)}
                    placeholder="Optional"
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg"
                  />
                </div>

                <div>
                  <label htmlFor="item-gst" className="block text-xs font-medium text-slate-700 mb-1">
                    GST Slab (%)
                  </label>
                  <select
                    id="item-gst"
                    value={gstRate}
                    onChange={(e) => setGstRate(Number(e.target.value))}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
                  >
                    {[0, 5, 12, 18, 28].map((r) => (
                      <option key={r} value={r}>
                        GST {r}%
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="item-hsn" className="block text-xs font-medium text-slate-700 mb-1">
                    HSN / SAC Code
                  </label>
                  <input
                    id="item-hsn"
                    type="text"
                    value={hsnCode}
                    onChange={(e) => setHsnCode(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg"
                  />
                </div>

                <div>
                  <label htmlFor="item-category" className="block text-xs font-medium text-slate-700 mb-1">
                    Category
                  </label>
                  <input
                    id="item-category"
                    type="text"
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                  />
                </div>

                <div>
                  <label htmlFor="item-batch" className="block text-xs font-medium text-slate-700 mb-1">
                    Batch No. (Optional)
                  </label>
                  <input
                    id="item-batch"
                    type="text"
                    value={batchNo}
                    onChange={(e) => setBatchNo(e.target.value)}
                    placeholder="e.g. B26-12"
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg"
                  />
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label htmlFor="item-stock" className="block text-xs font-medium text-slate-700 mb-1">
                      Opening Stock
                    </label>
                    <input
                      id="item-stock"
                      type="number"
                      min={0}
                      value={stockQty}
                      onChange={(e) => setStockQty(e.target.value)}
                      className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg"
                    />
                  </div>
                  <div>
                    <label htmlFor="item-unit" className="block text-xs font-medium text-slate-700 mb-1">
                      Unit
                    </label>
                    <select
                      id="item-unit"
                      value={unit}
                      onChange={(e) => setUnit(e.target.value)}
                      className="w-full px-2 py-2 text-sm border border-slate-200 rounded-lg bg-white"
                    >
                      {['PCS', 'PKT', 'BAG', 'KG', 'LTR', 'BTL', 'BOX', 'STR'].map((u) => (
                        <option key={u} value={u}>
                          {u}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              </div>

              {/* Live Barcode Preview */}
              {barcode.trim().length >= 4 && (
                <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg flex items-center justify-between">
                  <div className="text-xs text-slate-600">
                    <p className="font-semibold text-slate-900">Live Vector Barcode Preview</p>
                    <p>Ready for USB scanner &amp; thermal label printer</p>
                  </div>
                  <BarcodeSvg value={barcode.trim()} height={36} width={1.3} fontSize={10} />
                </div>
              )}

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setAddModalOpen(false)}
                  className="px-4 py-2 text-sm font-medium text-slate-600 hover:text-slate-900"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 bg-[#1C92F1] text-white text-sm font-semibold rounded-lg hover:bg-[#127CD4]"
                >
                  {editingItemId ? 'Save Changes' : 'Save Item'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Barcode Label Printer Modal */}
      {labelItem && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4 overflow-y-auto"
          role="dialog"
          aria-modal="true"
          aria-labelledby="barcode-label-title"
        >
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-2xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h2 id="barcode-label-title" className="text-base font-bold text-slate-900">
                  Barcode Label Print Studio — {labelItem.name}
                </h2>
                <p className="text-xs text-slate-500">
                  EAN-13 / Code128 vector stickers for thermal roll or A4 label sheet
                </p>
              </div>
              <button
                type="button"
                aria-label="Close barcode studio"
                onClick={() => setLabelItem(null)}
                className="p-1.5 text-slate-500 hover:text-slate-900"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4">
              <div className="flex flex-wrap items-end justify-between gap-4">
                <div className="flex items-center gap-3">
                  <div>
                    <label htmlFor="label-size" className="block text-xs font-medium text-slate-600 mb-1">
                      Label Roll / Sheet Size
                    </label>
                    <select
                      id="label-size"
                      value={labelSize}
                      onChange={(e) => setLabelSize(e.target.value as '50x25' | '38x25' | 'a4')}
                      className="px-3 py-1.5 text-xs border border-slate-200 rounded-lg bg-white"
                    >
                      <option value="50x25">50 × 25 mm Thermal Sticker</option>
                      <option value="38x25">38 × 25 mm Compact Sticker</option>
                      <option value="a4">A4 24-Label Sheet</option>
                    </select>
                  </div>
                  <div>
                    <label htmlFor="label-copies" className="block text-xs font-medium text-slate-600 mb-1">
                      Copies
                    </label>
                    <input
                      id="label-copies"
                      type="number"
                      min={1}
                      max={24}
                      value={labelCopies}
                      onChange={(e) =>
                        setLabelCopies(Math.min(24, Math.max(1, Number(e.target.value) || 1)))
                      }
                      className="w-20 px-3 py-1.5 text-xs font-mono border border-slate-200 rounded-lg"
                    />
                  </div>
                </div>

                {canPrintBulkLabels ? (
                  <button
                    type="button"
                    onClick={() => {
                      onLabelPrinted?.(labelCopies);
                      window.print();
                    }}
                    className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#1C92F1] text-white text-xs font-semibold rounded-lg hover:bg-[#127CD4]"
                  >
                    <Printer className="w-3.5 h-3.5" />
                    Print {labelCopies} Labels
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      setLabelItem(null);
                      onRequirePaidPlan(
                        'starter',
                        'Purchase any Billora plan (starting ₹150/mo) to print EAN-13 barcode stickers.'
                      );
                    }}
                    className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#0B3A66] text-white text-xs font-semibold rounded-lg hover:bg-[#1C92F1] transition-colors"
                  >
                    <Lock className="w-3.5 h-3.5" />
                    Purchase Plan to Print Labels
                  </button>
                )}
              </div>

              <div
                id="billora-print-area"
                className="bg-slate-50 border border-slate-200 rounded-lg p-4 grid grid-cols-2 sm:grid-cols-3 gap-3 max-h-[340px] overflow-y-auto"
              >
                {Array.from({ length: labelCopies }).map((_, idx) => (
                  <div
                    key={idx}
                    className="bg-white border border-dashed border-slate-300 rounded p-2.5 text-center flex flex-col items-center"
                  >
                    <p className="text-[10px] font-bold text-slate-900 truncate w-full">
                      {business.businessName}
                    </p>
                    <p className="text-[11px] font-medium text-slate-700 truncate w-full">
                      {labelItem.name}
                    </p>
                    <BarcodeSvg
                      value={labelItem.barcode}
                      height={labelSize === '38x25' ? 28 : 34}
                      width={1.15}
                      fontSize={9}
                      className="max-w-full"
                    />
                    <p className="text-[10px] font-mono font-bold text-slate-900">
                      MRP {formatINR(labelItem.mrp, false)} · Sale {formatINR(labelItem.salePrice, false)}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}
      {/* Dedicated Scan Product QR & Name to Stock Modal */}
      <ScanQrToStockModal
        isOpen={scanQrStockOpen}
        business={business}
        items={items}
        lastHardwareScan={lastHardwareScan}
        onClose={() => setScanQrStockOpen(false)}
        onAddItem={onAddItem}
        onEditItem={onEditItem}
        onUpdateStock={onUpdateStock}
      />
    </div>
  );
}

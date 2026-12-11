import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Eye,
  FilePlus2,
  Lock,
  MessageCircle,
  Plus,
  ScanBarcode,
  Search,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import type {
  BillDesignSettings,
  BusinessProfile,
  InventoryItem,
  Invoice,
  InvoiceType,
  Party,
  PaymentMode,
} from '../types/borebill';
import {
  buildWhatsAppBillUrl,
  calculateInvoiceTotals,
  findItemByBarcode,
  formatINR,
} from '../utils/billing';
import { matchQrToInventory, parseScannedQrPayload } from '../utils/qrScanner';
import { normalizeEditableCustomerName } from '../utils/syncUtils';

interface InvoicesViewProps {
  business: BusinessProfile;
  billDesign: BillDesignSettings;
  items: InventoryItem[];
  parties: Party[];
  invoices: Invoice[];
  initialCreateOpen?: boolean;
  onCloseInitialCreate?: () => void;
  onCreateInvoice: (invoice: Invoice, soldLines: { itemId: string; qty: number }[]) => void;
  onMarkPaid: (invoiceId: string) => void;
  onPreviewInvoice: (invoice: Invoice) => void;
  onOpenGstVerify: () => void;
}

interface DraftLine {
  itemId: string;
  name: string;
  barcode: string;
  hsnCode: string;
  qty: number;
  unit: string;
  rate: number;
  discountPct: number;
  gstRate: number;
}

export function InvoicesView({
  business,
  billDesign,
  items,
  parties,
  invoices,
  initialCreateOpen = false,
  onCloseInitialCreate,
  onCreateInvoice,
  onMarkPaid,
  onPreviewInvoice,
  onOpenGstVerify,
}: InvoicesViewProps) {
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<'all' | InvoiceType>('all');
  const [createOpen, setCreateOpen] = useState(initialCreateOpen);

  // Sync external create trigger
  React.useEffect(() => {
    if (initialCreateOpen) {
      setCreateOpen(true);
    }
  }, [initialCreateOpen]);

  const closeCreate = () => {
    setCreateOpen(false);
    onCloseInitialCreate?.();
  };

  const defaultWalkinParty = useMemo<Party>(
    () => ({
      id: 'party-walkin',
      ownerId: business.ownerId,
      name: 'Walk-in Cash Customer',
      type: 'customer',
      phone: '',
      gstin: '',
      address: 'Counter Billing',
      stateCode: business.stateCode,
      balance: 0,
    }),
    [business.ownerId, business.stateCode]
  );

  const customerParties = useMemo(() => {
    const customers = parties.filter((p) => p.type === 'customer');
    return customers.length > 0 ? customers : [defaultWalkinParty];
  }, [parties, defaultWalkinParty]);

  // Draft invoice state
  const [invoiceType, setInvoiceType] = useState<InvoiceType>('tax_invoice');
  const [partyId, setPartyId] = useState<string>(
    customerParties[0]?.id || defaultWalkinParty.id
  );
  const [customerNameInput, setCustomerNameInput] = useState<string>(
    customerParties[0]?.name || defaultWalkinParty.name
  );
  const [date, setDate] = useState<string>(new Date().toISOString().slice(0, 10));
  const [paymentMode, setPaymentMode] = useState<PaymentMode>('upi');
  const [paidStatus, setPaidStatus] = useState<'paid' | 'unpaid'>('paid');
  const [notes, setNotes] = useState('');
  const [scanCode, setScanCode] = useState('');
  const [draftLines, setDraftLines] = useState<DraftLine[]>(() => {
    const first = items[0];
    return first
      ? [
          {
            itemId: first.id,
            name: first.name,
            barcode: first.barcode,
            hsnCode: first.hsnCode,
            qty: 1,
            unit: first.unit,
            rate: first.salePrice,
            discountPct: 0,
            gstRate: first.gstRate,
          },
        ]
      : [];
  });
  const [applyGst, setApplyGst] = useState<boolean>(true);
  const [formError, setFormError] = useState('');

  const selectedParty = useMemo(
    () => customerParties.find((p) => p.id === partyId) || customerParties[0] || defaultWalkinParty,
    [customerParties, partyId, defaultWalkinParty]
  );

  const isInterState = Boolean(
    selectedParty && selectedParty.stateCode && selectedParty.stateCode !== business.stateCode
  );

  const gstAllowed = Boolean(business.gstVerified && applyGst);

  const effectiveDraftLines = useMemo(
    () =>
      draftLines.map((l) => ({
        ...l,
        gstRate: gstAllowed ? l.gstRate : 0,
      })),
    [draftLines, gstAllowed]
  );

  const totals = useMemo(
    () => calculateInvoiceTotals(effectiveDraftLines, isInterState, 0),
    [effectiveDraftLines, isInterState]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return invoices.filter((inv) => {
      if (typeFilter !== 'all' && inv.invoiceType !== typeFilter) return false;
      if (!q) return true;
      return (
        inv.invoiceNumber.toLowerCase().includes(q) ||
        inv.partyName.toLowerCase().includes(q)
      );
    });
  }, [invoices, search, typeFilter]);

  const addCatalogItemToDraft = (item: InventoryItem) => {
    setDraftLines((prev) => {
      const idx = prev.findIndex((l) => l.itemId === item.id);
      if (idx >= 0) {
        return prev.map((l, i) => (i === idx ? { ...l, qty: l.qty + 1 } : l));
      }
      return [
        ...prev,
        {
          itemId: item.id,
          name: item.name,
          barcode: item.barcode,
          hsnCode: item.hsnCode,
          qty: 1,
          unit: item.unit,
          rate: item.salePrice,
          discountPct: 0,
          gstRate: item.gstRate,
        },
      ];
    });
  };

  const addCustomManualLine = () => {
    setFormError('');
    setDraftLines((prev) => [
      ...prev,
      {
        itemId: `custom-${Date.now()}-${prev.length + 1}`,
        name: `Store Item ${prev.length + 1}`,
        barcode: '',
        hsnCode: '',
        qty: 1,
        unit: 'PCS',
        rate: 100,
        discountPct: 0,
        gstRate: 0,
      },
    ]);
  };

  const handleBarcodeAdd = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = scanCode.trim();
    if (!cleaned) return;
    const match =
      findItemByBarcode(items, cleaned) ||
      matchQrToInventory(parseScannedQrPayload(cleaned), items);
    if (match) {
      addCatalogItemToDraft(match);
      setScanCode('');
      setFormError('');
    } else {
      setFormError(`Scanned QR / barcode "${cleaned}" not found in Stock. Add it in Items & Stock first.`);
    }
  };

  const handleSaveInvoice = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    if (!selectedParty) {
      setFormError('Please select a customer party.');
      return;
    }
    if (draftLines.length === 0) {
      setFormError('Add at least one line item to generate an invoice.');
      return;
    }

    const prefix =
      invoiceType === 'quotation'
        ? 'QTN'
        : invoiceType === 'challan'
          ? 'DC'
          : 'BLR/26-27';
    const seq = String(105 + invoices.length).padStart(4, '0');
    const isPaid = paidStatus === 'paid' && paymentMode !== 'credit';

    const resolvedCustomerName = normalizeEditableCustomerName(
      customerNameInput,
      selectedParty.name
    );

    const newInv: Invoice = {
      id: `inv-${Date.now()}`,
      ownerId: business.ownerId,
      invoiceNumber: `${prefix}/${seq}`,
      invoiceType,
      partyId: selectedParty.id,
      partyName: resolvedCustomerName,
      partyGstin: selectedParty.gstin,
      placeOfSupply: selectedParty.stateCode || business.stateCode,
      isInterState,
      date,
      status: isPaid ? 'paid' : 'unpaid',
      paymentMode: isPaid ? paymentMode : 'credit',
      ...totals,
      paidAmount: isPaid ? totals.grandTotal : 0,
      balanceDue: isPaid ? 0 : totals.grandTotal,
      notes: notes.trim() || undefined,
    };

    const deductLines =
      invoiceType === 'tax_invoice' || invoiceType === 'pos_receipt'
        ? draftLines.map((l) => ({ itemId: l.itemId, qty: l.qty }))
        : [];

    onCreateInvoice(newInv, deductLines);
    closeCreate();
    setNotes('');
  };

  return (
    <div className="space-y-5">
      {/* Toolbar */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5 flex-1 min-w-[240px]">
          <div className="relative flex-1 max-w-sm">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search invoice number or customer"
              aria-label="Search invoices"
              className="w-full pl-9 pr-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-[#1C92F1]"
            />
          </div>
          <div className="flex items-center gap-0.5 p-1 bg-slate-100 rounded-lg">
            {(
              [
                ['all', 'All'],
                ['tax_invoice', 'Tax Invoice'],
                ['pos_receipt', 'POS Bills'],
                ['quotation', 'Quotations'],
              ] as const
            ).map(([val, label]) => (
              <button
                key={val}
                type="button"
                onClick={() => setTypeFilter(val)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  typeFilter === val
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <button
          type="button"
          onClick={() => setCreateOpen(true)}
          className="inline-flex items-center gap-2 px-4 py-2 bg-[#1C92F1] text-white text-sm font-semibold rounded-lg hover:bg-[#127CD4] transition-colors whitespace-nowrap"
        >
          <FilePlus2 className="w-4 h-4" />
          Create Sales Invoice
        </button>
      </div>

      {/* Invoices Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/70 text-xs text-slate-500">
                <th className="py-3 px-4 text-left font-medium">Date</th>
                <th className="py-3 px-3 text-left font-medium">Invoice No.</th>
                <th className="py-3 px-3 text-left font-medium">Customer / GSTIN</th>
                <th className="py-3 px-3 text-left font-medium">Status</th>
                <th className="py-3 px-3 text-right font-medium">Taxable</th>
                <th className="py-3 px-3 text-right font-medium">GST</th>
                <th className="py-3 px-3 text-right font-medium">Total</th>
                <th className="py-3 px-4 text-right font-medium">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-10 px-4 text-center text-xs text-slate-500">
                    No bills created yet. Click <strong>Create Sales Invoice</strong> above to generate your first bill with your shop details &amp; QR.
                  </td>
                </tr>
              ) : (
                filtered.map((inv) => (
                <tr key={inv.id} className="hover:bg-slate-50/70">
                  <td className="py-3 px-4 font-mono text-xs text-slate-600 whitespace-nowrap">
                    {inv.date}
                  </td>
                  <td className="py-3 px-3 font-mono text-xs font-semibold text-slate-900 whitespace-nowrap">
                    {inv.invoiceNumber}
                  </td>
                  <td className="py-3 px-3">
                    <div className="font-medium text-slate-900">{inv.partyName}</div>
                    <div className="text-[11px] font-mono text-slate-500">
                      {inv.partyGstin || 'B2C Unregistered'} · {inv.placeOfSupply}
                    </div>
                  </td>
                  <td className="py-3 px-3 text-xs whitespace-nowrap">
                    <span
                      className={
                        inv.status === 'paid'
                          ? 'text-emerald-700 font-semibold'
                          : inv.status === 'partial'
                            ? 'text-amber-700 font-semibold'
                            : 'text-red-600 font-semibold'
                      }
                    >
                      {inv.status.toUpperCase()}
                    </span>
                    {inv.balanceDue > 0 && (
                      <div className="text-[11px] font-mono text-slate-500">
                        Due {formatINR(inv.balanceDue, false)}
                      </div>
                    )}
                  </td>
                  <td className="py-3 px-3 text-right font-mono text-xs tabular-nums text-slate-600">
                    {formatINR(inv.subtotal)}
                  </td>
                  <td className="py-3 px-3 text-right font-mono text-xs tabular-nums text-slate-600">
                    {formatINR(inv.totalTax)}
                  </td>
                  <td className="py-3 px-3 text-right font-mono font-bold tabular-nums text-slate-900">
                    {formatINR(inv.grandTotal)}
                  </td>
                  <td className="py-3 px-4 text-right whitespace-nowrap">
                    <div className="inline-flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => onPreviewInvoice(inv)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 border border-slate-200 rounded-lg hover:border-[#1C92F1] hover:text-[#1C92F1]"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        View / Print
                      </button>
                      <a
                        href={
                          buildWhatsAppBillUrl({
                            invoice: inv,
                            businessName: business.businessName,
                            businessGstin: business.gstin,
                            businessPhone: business.phone,
                            shopUpiId: billDesign.showShopUpiQr ? billDesign.shopUpiId : undefined,
                            customerPhone: parties.find((p) => p.id === inv.partyId)?.phone,
                          }).url
                        }
                        target="_blank"
                        rel="noopener noreferrer"
                        title={`Send ${inv.invoiceNumber} to WhatsApp`}
                        aria-label={`Send ${inv.invoiceNumber} on WhatsApp`}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-emerald-700 border border-emerald-200 bg-emerald-50 rounded-lg hover:bg-emerald-100"
                      >
                        <MessageCircle className="w-3.5 h-3.5" />
                        WhatsApp
                      </a>
                      {inv.status !== 'paid' && (
                        <button
                          type="button"
                          onClick={() => onMarkPaid(inv.id)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-[#0B3A66] border border-[#BCE0FD] bg-[#EFF7FF] rounded-lg hover:bg-[#DCEEFF]"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          Settle
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Create GST Invoice Modal */}
      {createOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4 overflow-y-auto"
          role="dialog"
          aria-modal="true"
          aria-labelledby="create-invoice-title"
        >
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-3xl max-h-[92vh] flex flex-col overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h2 id="create-invoice-title" className="text-base font-bold text-slate-900">
                  Create GST Sales Invoice
                </h2>
                <p className="text-xs text-slate-500">
                  Automatic CGST/SGST or IGST tax calculation with barcode item lookup
                </p>
              </div>
              <button
                type="button"
                aria-label="Close create invoice modal"
                onClick={closeCreate}
                className="p-1.5 text-slate-500 hover:text-slate-900"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-4">
              {formError && (
                <p className="text-xs font-medium text-red-600 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
                  {formError}
                </p>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label htmlFor="inv-type" className="block text-xs font-medium text-slate-700 mb-1">
                    Document Type
                  </label>
                  <select
                    id="inv-type"
                    value={invoiceType}
                    onChange={(e) => setInvoiceType(e.target.value as InvoiceType)}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
                  >
                    <option value="tax_invoice">GST Tax Invoice</option>
                    <option value="quotation">Quotation / Estimate</option>
                    <option value="challan">Delivery Challan</option>
                  </select>
                </div>

                <div>
                  <label htmlFor="inv-party" className="block text-xs font-medium text-slate-700 mb-1">
                    Saved Khata Party
                  </label>
                  <select
                    id="inv-party"
                    value={selectedParty.id}
                    onChange={(e) => {
                      const nextId = e.target.value;
                      setPartyId(nextId);
                      const match = customerParties.find((p) => p.id === nextId);
                      if (match) setCustomerNameInput(match.name);
                    }}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
                  >
                    {customerParties.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="inv-date" className="block text-xs font-medium text-slate-700 mb-1">
                    Invoice Date
                  </label>
                  <input
                    id="inv-date"
                    type="date"
                    value={date}
                    onChange={(e) => setDate(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="inv-customer-name"
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  Customer Name on Bill (Editable)
                </label>
                <input
                  id="inv-customer-name"
                  data-testid="inv-customer-name-input"
                  type="text"
                  maxLength={120}
                  value={customerNameInput}
                  onChange={(e) => setCustomerNameInput(e.target.value)}
                  placeholder="Type or edit customer name to print on bill"
                  className="w-full px-3 py-2 text-sm font-medium text-slate-900 border border-slate-200 rounded-lg bg-white focus:outline-none focus:border-[#5643E8]"
                />
              </div>

              {/* Barcode Quick Add Row */}
              <div className="flex flex-wrap items-center gap-2 p-3 bg-slate-50 border border-slate-200 rounded-lg">
                <form onSubmit={handleBarcodeAdd} className="flex items-center gap-2 flex-1 min-w-[220px]">
                  <ScanBarcode className="w-4 h-4 text-[#1C92F1] shrink-0" />
                  <input
                    type="text"
                    value={scanCode}
                    onChange={(e) => setScanCode(e.target.value)}
                    placeholder="Scan barcode or SKU + Enter"
                    className="flex-1 px-2.5 py-1.5 text-xs font-mono border border-slate-200 rounded-md bg-white"
                  />
                  <button
                    type="submit"
                    className="px-3 py-1.5 text-xs font-semibold bg-[#0B3A66] text-white rounded-md hover:bg-[#1C92F1]"
                  >
                    Scan
                  </button>
                </form>

                <select
                  aria-label="Add product from inventory"
                  defaultValue=""
                  onChange={(e) => {
                    const match = items.find((i) => i.id === e.target.value);
                    if (match) addCatalogItemToDraft(match);
                    e.target.value = '';
                  }}
                  className="px-3 py-1.5 text-xs border border-slate-200 rounded-md bg-white"
                >
                  <option value="" disabled>
                    + Add Item from Catalog
                  </option>
                  {items.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.name} ({formatINR(item.salePrice, false)})
                    </option>
                  ))}
                </select>

                <button
                  type="button"
                  data-testid="add-custom-line-btn"
                  onClick={addCustomManualLine}
                  className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold bg-[#EFF7FF] text-[#0B3A66] border border-[#BCE0FD] rounded-md hover:bg-[#DCEEFF] whitespace-nowrap"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Add Custom Item
                </button>
              </div>

              {/* Govt Portal GSTIN Verification Gate inside Invoice Builder */}
              {business.gstVerified ? (
                <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-lg flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="flex items-center gap-2 text-emerald-800 font-semibold">
                    <ShieldCheck className="w-4 h-4 shrink-0" />
                    <span>
                      Govt Portal Verified GSTIN: <strong className="font-mono">{business.gstin}</strong> · Edit GST % per item below
                    </span>
                  </div>
                  <label className="inline-flex items-center gap-1.5 font-semibold text-emerald-900 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={applyGst}
                      onChange={(e) => setApplyGst(e.target.checked)}
                      className="rounded border-emerald-400 text-emerald-600"
                    />
                    Apply GST Charges on Bill
                  </label>
                </div>
              ) : (
                <div className="p-3 bg-amber-50 border border-amber-200 rounded-lg flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="flex items-center gap-2 text-amber-900">
                    <Lock className="w-4 h-4 shrink-0 text-amber-700" />
                    <span>
                      <strong>GST Charges Locked (0%):</strong> Confirm your shop GSTIN on the Govt GST Portal first to enable CGST/SGST/IGST on invoices.
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={onOpenGstVerify}
                    className="px-3 py-1.5 bg-[#0B3A66] text-white font-semibold rounded-md hover:bg-[#1C92F1] whitespace-nowrap"
                  >
                    Verify GSTIN on Govt Portal
                  </button>
                </div>
              )}

              {/* Line Items Table */}
              <div className="border border-slate-200 rounded-lg overflow-hidden">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-slate-500">
                      <th className="py-2 px-3 text-left font-medium">Item</th>
                      <th className="py-2 px-2 text-right font-medium w-20">Qty</th>
                      <th className="py-2 px-2 text-right font-medium w-24">Rate (₹)</th>
                      <th className="py-2 px-2 text-right font-medium w-24">GST %</th>
                      <th className="py-2 px-3 text-right font-medium w-24">Total</th>
                      <th className="py-2 px-2 w-8" />
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {draftLines.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="py-6 px-3 text-center text-slate-500">
                          No items added yet. Click <strong>+ Add Custom Item</strong> above or scan a barcode to add items to your bill.
                        </td>
                      </tr>
                    ) : (
                      draftLines.map((line, idx) => (
                        <tr key={`${line.itemId}-${idx}`}>
                          <td className="py-2 px-3 font-medium text-slate-900">
                            <input
                              type="text"
                              aria-label={`Item name ${idx + 1}`}
                              value={line.name}
                              onChange={(e) =>
                                setDraftLines((prev) =>
                                  prev.map((l, i) => (i === idx ? { ...l, name: e.target.value } : l))
                                )
                              }
                              className="w-full px-2 py-1 text-xs font-medium text-slate-900 border border-slate-200 rounded bg-white"
                            />
                            {line.hsnCode && (
                              <div className="text-[10px] font-mono text-slate-400 mt-0.5">
                                HSN {line.hsnCode}
                              </div>
                            )}
                          </td>
                        <td className="py-2 px-2">
                          <input
                            type="number"
                            min={1}
                            value={line.qty}
                            onChange={(e) =>
                              setDraftLines((prev) =>
                                prev.map((l, i) =>
                                  i === idx ? { ...l, qty: Math.max(1, Number(e.target.value) || 1) } : l
                                )
                              )
                            }
                            className="w-full px-2 py-1 text-right font-mono border border-slate-200 rounded"
                          />
                        </td>
                        <td className="py-2 px-2">
                          <input
                            type="number"
                            min={0}
                            value={line.rate}
                            onChange={(e) =>
                              setDraftLines((prev) =>
                                prev.map((l, i) =>
                                  i === idx ? { ...l, rate: Math.max(0, Number(e.target.value) || 0) } : l
                                )
                              )
                            }
                            className="w-full px-2 py-1 text-right font-mono border border-slate-200 rounded"
                          />
                        </td>
                        <td className="py-2 px-2 text-right font-mono">
                          {gstAllowed ? (
                            <select
                              aria-label={`GST rate for ${line.name}`}
                              value={line.gstRate}
                              onChange={(e) =>
                                setDraftLines((prev) =>
                                  prev.map((l, i) =>
                                    i === idx ? { ...l, gstRate: Number(e.target.value) } : l
                                  )
                                )
                              }
                              className="w-full px-1.5 py-1 text-right font-mono border border-slate-200 rounded bg-white"
                            >
                              {[0, 5, 12, 18, 28].map((r) => (
                                <option key={r} value={r}>
                                  {r}%
                                </option>
                              ))}
                            </select>
                          ) : (
                            <span className="text-amber-700 font-semibold">0%</span>
                          )}
                        </td>
                        <td className="py-2 px-3 text-right font-mono font-semibold">
                          {formatINR(totals.items[idx]?.lineTotal || 0)}
                        </td>
                        <td className="py-2 px-2 text-center">
                          <button
                            type="button"
                            aria-label={`Remove ${line.name}`}
                            onClick={() =>
                              setDraftLines((prev) => prev.filter((_, i) => i !== idx))
                            }
                            className="text-slate-400 hover:text-red-600"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>

              {/* Payment & Summary */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
                <div className="space-y-3">
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label htmlFor="inv-status" className="block text-xs font-medium text-slate-700 mb-1">
                        Payment Status
                      </label>
                      <select
                        id="inv-status"
                        value={paidStatus}
                        onChange={(e) => setPaidStatus(e.target.value as 'paid' | 'unpaid')}
                        className="w-full px-2.5 py-2 text-xs border border-slate-200 rounded-lg bg-white"
                      >
                        <option value="paid">Paid Immediately</option>
                        <option value="unpaid">Credit / Unpaid</option>
                      </select>
                    </div>
                    <div>
                      <label htmlFor="inv-mode" className="block text-xs font-medium text-slate-700 mb-1">
                        Mode
                      </label>
                      <select
                        id="inv-mode"
                        value={paymentMode}
                        onChange={(e) => setPaymentMode(e.target.value as PaymentMode)}
                        className="w-full px-2.5 py-2 text-xs border border-slate-200 rounded-lg bg-white"
                      >
                        <option value="upi">UPI</option>
                        <option value="cash">Cash</option>
                        <option value="card">Card</option>
                        <option value="credit">Party Khata</option>
                      </select>
                    </div>
                  </div>
                  <div>
                    <label htmlFor="inv-notes" className="block text-xs font-medium text-slate-700 mb-1">
                      Invoice Notes
                    </label>
                    <input
                      id="inv-notes"
                      type="text"
                      value={notes}
                      onChange={(e) => setNotes(e.target.value)}
                      placeholder="Optional delivery or payment terms"
                      className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
                    />
                  </div>
                </div>

                <div className="bg-slate-50 border border-slate-200 rounded-lg p-3.5 text-xs space-y-1.5">
                  <div className="flex justify-between text-slate-600">
                    <span>Taxable Value</span>
                    <span className="font-mono">{formatINR(totals.subtotal)}</span>
                  </div>
                  {isInterState ? (
                    <div className="flex justify-between text-slate-600">
                      <span>IGST ({selectedParty?.stateCode})</span>
                      <span className="font-mono">{formatINR(totals.igst)}</span>
                    </div>
                  ) : (
                    <div className="flex justify-between text-slate-600">
                      <span>CGST + SGST</span>
                      <span className="font-mono">
                        {formatINR(totals.cgst)} + {formatINR(totals.sgst)}
                      </span>
                    </div>
                  )}
                  <div className="flex justify-between pt-2 border-t border-slate-200 text-sm font-bold text-slate-900">
                    <span>Grand Total</span>
                    <span className="font-mono">{formatINR(totals.grandTotal)}</span>
                  </div>
                </div>
              </div>
            </div>

            <div className="px-5 py-3.5 border-t border-slate-200 bg-slate-50/70 flex justify-end gap-2">
              <button
                type="button"
                onClick={closeCreate}
                className="px-4 py-2 text-sm font-medium text-slate-600 hover:text-slate-900"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleSaveInvoice}
                className="inline-flex items-center gap-1.5 px-5 py-2 bg-[#1C92F1] text-white text-sm font-semibold rounded-lg hover:bg-[#127CD4]"
              >
                <Plus className="w-4 h-4" />
                Save &amp; Generate Invoice
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

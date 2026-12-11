import React, { useMemo, useState } from 'react';
import { Download, Lock } from 'lucide-react';
import type { BusinessProfile, InventoryItem, Invoice, PaidPlanId } from '../types/borebill';
import { buildGstr1Summary, formatINR, hasPlanAccess, toCsv } from '../utils/billing';

interface ReportsViewProps {
  business: BusinessProfile;
  items: InventoryItem[];
  invoices: Invoice[];
  onRequirePaidPlan: (planId: PaidPlanId, reason: string) => void;
}

export function ReportsView({
  business,
  items,
  invoices,
  onRequirePaidPlan,
}: ReportsViewProps) {
  const [tab, setTab] = useState<'gstr1' | 'stock' | 'pnl'>('gstr1');

  const gstr1 = useMemo(() => buildGstr1Summary(invoices), [invoices]);

  const stockMetrics = useMemo(() => {
    const purchaseVal = items.reduce((s, i) => s + i.purchasePrice * i.stockQty, 0);
    const saleVal = items.reduce((s, i) => s + i.salePrice * i.stockQty, 0);
    return { purchaseVal, saleVal, potentialMargin: saleVal - purchaseVal };
  }, [items]);

  const pnlMetrics = useMemo(() => {
    const grossSales = invoices
      .filter((i) => i.invoiceType === 'tax_invoice' || i.invoiceType === 'pos_receipt')
      .reduce((s, i) => s + i.subtotal, 0);
    const estimatedCogs = invoices
      .filter((i) => i.invoiceType === 'tax_invoice' || i.invoiceType === 'pos_receipt')
      .reduce((s, inv) => {
        const invCost = inv.items.reduce((ls, line) => {
          const item = items.find((i) => i.id === line.itemId);
          return ls + (item ? item.purchasePrice * line.qty : line.rate * 0.8 * line.qty);
        }, 0);
        return s + invCost;
      }, 0);
    const grossProfit = grossSales - estimatedCogs;
    return { grossSales, estimatedCogs, grossProfit };
  }, [invoices, items]);

  const canExportGst = hasPlanAccess(business.activePlan, 'growth');

  const handleExportCsv = () => {
    if (!canExportGst) {
      onRequirePaidPlan(
        'growth',
        'CA-ready GSTR-1 & Stock CSV exports require the Billora Growth plan (₹300/mo or ₹240/mo yearly).'
      );
      return;
    }

    let csvContent = '';
    let filename = 'billora-report.csv';

    if (tab === 'gstr1') {
      filename = 'billora-gstr1-sales.csv';
      csvContent = toCsv(
        ['Date', 'Invoice No', 'Party Name', 'GSTIN', 'Place of Supply', 'Taxable', 'CGST', 'SGST', 'IGST', 'Grand Total'],
        invoices.map((i) => [
          i.date,
          i.invoiceNumber,
          i.partyName,
          i.partyGstin || 'B2C',
          i.placeOfSupply,
          i.subtotal,
          i.cgst,
          i.sgst,
          i.igst,
          i.grandTotal,
        ])
      );
    } else {
      filename = 'billora-stock-valuation.csv';
      csvContent = toCsv(
        ['Item Name', 'SKU', 'Barcode', 'HSN', 'Qty', 'Unit', 'Purchase Price', 'Sale Price', 'Stock Value'],
        items.map((i) => [
          i.name,
          i.sku,
          i.barcode,
          i.hsnCode,
          i.stockQty,
          i.unit,
          i.purchasePrice,
          i.salePrice,
          i.purchasePrice * i.stockQty,
        ])
      );
    }

    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-5">
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
          {(
            [
              ['gstr1', 'GSTR-1 Sales Register'],
              ['stock', 'Stock Valuation'],
              ['pnl', 'Profit & Loss'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              className={`px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                tab === id
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={handleExportCsv}
          className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#0B3A66] text-white text-xs font-semibold rounded-lg hover:bg-[#1C92F1] transition-colors whitespace-nowrap"
        >
          {canExportGst ? <Download className="w-3.5 h-3.5" /> : <Lock className="w-3.5 h-3.5" />}
          {canExportGst ? 'Export CA CSV' : 'Unlock CA CSV Export (Growth)'}
        </button>
      </div>

      {tab === 'gstr1' && (
        <div className="space-y-5">
          <div className="bg-white border border-slate-200 rounded-xl grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-slate-200">
            <div className="p-4">
              <p className="text-xs text-slate-500">B2B Taxable ({gstr1.b2bCount} Inv)</p>
              <p className="text-xl font-bold font-mono tabular-nums text-slate-900 mt-1">
                {formatINR(gstr1.b2bTaxable)}
              </p>
            </div>
            <div className="p-4">
              <p className="text-xs text-slate-500">B2C Taxable ({gstr1.b2cCount} Inv)</p>
              <p className="text-xl font-bold font-mono tabular-nums text-slate-900 mt-1">
                {formatINR(gstr1.b2cTaxable)}
              </p>
            </div>
            <div className="p-4">
              <p className="text-xs text-slate-500">CGST + SGST Output</p>
              <p className="text-xl font-bold font-mono tabular-nums text-[#1C92F1] mt-1">
                {formatINR(gstr1.totalCgst + gstr1.totalSgst)}
              </p>
            </div>
            <div className="p-4">
              <p className="text-xs text-slate-500">IGST Output</p>
              <p className="text-xl font-bold font-mono tabular-nums text-slate-900 mt-1">
                {formatINR(gstr1.totalIgst)}
              </p>
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200">
              <h3 className="text-sm font-bold text-slate-900">GSTR-1 Invoice-Wise Tax Breakup</h3>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-500">
                    <th className="py-2.5 px-4 text-left font-medium">Invoice</th>
                    <th className="py-2.5 px-3 text-left font-medium">Recipient &amp; GSTIN</th>
                    <th className="py-2.5 px-3 text-right font-medium">Taxable</th>
                    <th className="py-2.5 px-3 text-right font-medium">CGST</th>
                    <th className="py-2.5 px-3 text-right font-medium">SGST</th>
                    <th className="py-2.5 px-3 text-right font-medium">IGST</th>
                    <th className="py-2.5 px-4 text-right font-medium">Invoice Value</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {invoices.map((inv) => (
                    <tr key={inv.id}>
                      <td className="py-2.5 px-4 font-mono font-semibold text-slate-900">
                        {inv.invoiceNumber}
                      </td>
                      <td className="py-2.5 px-3">
                        <div className="font-medium text-slate-900">{inv.partyName}</div>
                        <div className="font-mono text-[11px] text-slate-500">
                          {inv.partyGstin || 'B2C Retail'}
                        </div>
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                        {formatINR(inv.subtotal)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                        {formatINR(inv.cgst)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                        {formatINR(inv.sgst)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                        {formatINR(inv.igst)}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono font-bold tabular-nums">
                        {formatINR(inv.grandTotal)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {tab === 'stock' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="p-5 border-b border-slate-200 grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <p className="text-xs text-slate-500">Purchase Cost Valuation</p>
              <p className="text-xl font-bold font-mono tabular-nums text-slate-900 mt-1">
                {formatINR(stockMetrics.purchaseVal)}
              </p>
            </div>
            <div>
              <p className="text-xs text-slate-500">Retail Sale Valuation</p>
              <p className="text-xl font-bold font-mono tabular-nums text-slate-900 mt-1">
                {formatINR(stockMetrics.saleVal)}
              </p>
            </div>
            <div>
              <p className="text-xs text-slate-500">Projected Gross Margin</p>
              <p className="text-xl font-bold font-mono tabular-nums text-emerald-700 mt-1">
                {formatINR(stockMetrics.potentialMargin)}
              </p>
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-500">
                  <th className="py-2.5 px-4 text-left font-medium">Item</th>
                  <th className="py-2.5 px-3 text-left font-medium">Barcode</th>
                  <th className="py-2.5 px-3 text-right font-medium">Closing Qty</th>
                  <th className="py-2.5 px-3 text-right font-medium">Cost / Unit</th>
                  <th className="py-2.5 px-4 text-right font-medium">Stock Value</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {items.map((item) => (
                  <tr key={item.id}>
                    <td className="py-2.5 px-4 font-medium text-slate-900">{item.name}</td>
                    <td className="py-2.5 px-3 font-mono text-slate-500">{item.barcode}</td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                      {item.stockQty} {item.unit}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                      {formatINR(item.purchasePrice)}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono font-semibold tabular-nums">
                      {formatINR(item.purchasePrice * item.stockQty)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'pnl' && (
        <div className="bg-white border border-slate-200 rounded-xl p-6 max-w-2xl space-y-4">
          <h3 className="text-base font-bold text-slate-900">Estimated Trading Profit &amp; Loss</h3>
          <div className="divide-y divide-slate-100 text-sm">
            <div className="py-3 flex justify-between">
              <span className="text-slate-600">Net Taxable Sales Revenue (Excl. GST)</span>
              <span className="font-mono font-semibold tabular-nums">
                {formatINR(pnlMetrics.grossSales)}
              </span>
            </div>
            <div className="py-3 flex justify-between">
              <span className="text-slate-600">Less: Estimated Cost of Goods Sold (COGS)</span>
              <span className="font-mono font-semibold tabular-nums text-red-600">
                - {formatINR(pnlMetrics.estimatedCogs)}
              </span>
            </div>
            <div className="py-3 flex justify-between text-base font-bold">
              <span className="text-slate-900">Gross Trading Profit</span>
              <span className="font-mono tabular-nums text-emerald-700">
                {formatINR(pnlMetrics.grossProfit)}
              </span>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

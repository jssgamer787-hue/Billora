import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  Boxes,
  CalendarClock,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock3,
  Crown,
  FileText,
  Lock,
  Plus,
  Printer,
  QrCode,
  Receipt,
  ScanBarcode,
  ShieldCheck,
  SlidersHorizontal,
  Smartphone,
  Users,
} from 'lucide-react';
import type {
  AppRoute,
  BusinessProfile,
  InventoryItem,
  Invoice,
  Party,
  UsageMetrics,
} from '../types/borebill';
import { BOREBILL_PLANS, MERCHANT_UPI_ID, calculatePlanPrice, formatINR } from '../utils/billing';
import type { ConnectedPrinterInfo } from '../utils/printer';
import type { ConnectedScannerInfo } from '../utils/scanner';
import { RevenueCharts } from './RevenueCharts';
import { PWAInstallButton } from '../hooks/usePWAInstall';
import type { ManualDataTab } from './QuickManualDataModal';

interface DashboardViewProps {
  business: BusinessProfile;
  items: InventoryItem[];
  parties: Party[];
  invoices: Invoice[];
  usage: UsageMetrics;
  connectedScanner: ConnectedScannerInfo | null;
  connectedPrinter: ConnectedPrinterInfo | null;
  onOpenScannerConnect: () => void;
  onOpenPrinterConnect: () => void;
  onOpenGstVerify: () => void;
  onNavigate: (route: AppRoute) => void;
  onOpenCreateInvoice: () => void;
  onOpenManualData: (tab: ManualDataTab) => void;
  onOpenScanQr: () => void;
  onPreviewInvoice: (invoice: Invoice) => void;
  onOpenUpgrade: () => void;
}

const MONTH_LABELS = [
  'Jan',
  'Feb',
  'March',
  'April',
  'May',
  'June',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];

const WEEKDAY_HEADERS = ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'];

function parseIsoParts(dateStr: string): { year: number; month: number; day: number } | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(dateStr.trim());
  if (!m) return null;
  return {
    year: Number(m[1]),
    month: Number(m[2]) - 1,
    day: Number(m[3]),
  };
}

export function DashboardView({
  business,
  items,
  parties,
  invoices,
  usage,
  connectedScanner,
  connectedPrinter,
  onOpenScannerConnect,
  onOpenPrinterConnect,
  onOpenGstVerify,
  onNavigate,
  onOpenCreateInvoice,
  onOpenManualData,
  onOpenScanQr,
  onPreviewInvoice,
  onOpenUpgrade,
}: DashboardViewProps) {
  const now = useMemo(() => new Date(), []);
  const [selectedYear, setSelectedYear] = useState(now.getFullYear());
  const [selectedMonth, setSelectedMonth] = useState(now.getMonth());
  const [selectedDay, setSelectedDay] = useState(now.getDate());
  const [statusFilter, setStatusFilter] = useState<'all' | 'paid' | 'partial' | 'unpaid'>('all');
  const [dueFilter, setDueFilter] = useState<'all' | 'collect' | 'pay'>('all');

  // Core KPI metrics computed purely from real shopkeeper records
  const kpis = useMemo(() => {
    const toCollect = parties.reduce((acc, p) => (p.balance > 0 ? acc + p.balance : acc), 0);
    const toPay = parties.reduce((acc, p) => (p.balance < 0 ? acc + Math.abs(p.balance) : acc), 0);
    const totalSales = invoices
      .filter((i) => i.invoiceType === 'tax_invoice' || i.invoiceType === 'pos_receipt')
      .reduce((acc, i) => acc + i.grandTotal, 0);
    const stockValue = items.reduce((acc, item) => acc + item.purchasePrice * item.stockQty, 0);
    const lowStockItems = items.filter((item) => item.stockQty <= item.lowStockAlert);
    const paidCount = invoices.filter((i) => i.status === 'paid').length;
    const unpaidCount = invoices.filter((i) => i.status !== 'paid').length;

    return {
      toCollect,
      toPay,
      totalSales,
      stockValue,
      lowStockItems,
      paidCount,
      unpaidCount,
    };
  }, [items, parties, invoices]);

  // Invoices grouped by day of the currently selected month & year
  const monthInvoicesByDay = useMemo(() => {
    const map = new Map<number, Invoice[]>();
    for (const inv of invoices) {
      if (statusFilter !== 'all' && inv.status !== statusFilter) continue;
      const parts = parseIsoParts(inv.date);
      if (!parts) continue;
      if (parts.year === selectedYear && parts.month === selectedMonth) {
        const list = map.get(parts.day) || [];
        list.push(inv);
        map.set(parts.day, list);
      }
    }
    return map;
  }, [invoices, selectedYear, selectedMonth, statusFilter]);

  // All invoices in selected month (unfiltered) for mini-calendar micro-dots
  const calendarDayDots = useMemo(() => {
    const map = new Map<number, { paid: number; unpaid: number; pos: number }>();
    for (const inv of invoices) {
      const parts = parseIsoParts(inv.date);
      if (!parts || parts.year !== selectedYear || parts.month !== selectedMonth) continue;
      const cur = map.get(parts.day) || { paid: 0, unpaid: 0, pos: 0 };
      if (inv.status === 'paid') cur.paid += 1;
      else cur.unpaid += 1;
      if (inv.invoiceType === 'pos_receipt') cur.pos += 1;
      map.set(parts.day, cur);
    }
    return map;
  }, [invoices, selectedYear, selectedMonth]);

  // Days in selected month & mini-calendar grid (Monday-first, matching screenshot)
  const daysInMonth = useMemo(
    () => new Date(selectedYear, selectedMonth + 1, 0).getDate(),
    [selectedYear, selectedMonth]
  );

  const miniCalendarCells = useMemo(() => {
    const firstDayJs = new Date(selectedYear, selectedMonth, 1).getDay(); // 0=Sun..6=Sat
    const mondayOffset = (firstDayJs + 6) % 7;
    const prevMonthDays = new Date(selectedYear, selectedMonth, 0).getDate();

    const cells: Array<{ day: number; inMonth: boolean }> = [];
    for (let i = mondayOffset - 1; i >= 0; i--) {
      cells.push({ day: prevMonthDays - i, inMonth: false });
    }
    for (let d = 1; d <= daysInMonth; d++) {
      cells.push({ day: d, inMonth: true });
    }
    while (cells.length % 7 !== 0) {
      cells.push({ day: cells.length - (mondayOffset + daysInMonth) + 1, inMonth: false });
    }
    return cells;
  }, [selectedYear, selectedMonth, daysInMonth]);

  // Visible 7-month window in horizontal pill bar
  const monthWindow = useMemo(() => {
    const start = Math.max(0, Math.min(5, selectedMonth - 2));
    return MONTH_LABELS.slice(start, start + 7).map((label, idx) => ({
      label,
      monthIndex: start + idx,
    }));
  }, [selectedMonth]);

  // Visible day rows in Billing Activity Calendar (shows 9 crisp consecutive days anchored around selectedDay, always including active days)
  const visibleTimelineDays = useMemo(() => {
    const clampedDay = Math.min(selectedDay, daysInMonth);
    const startDay = Math.max(1, Math.min(daysInMonth - 8, clampedDay - 7));
    const endDay = Math.min(daysInMonth, startDay + 8);
    const days: number[] = [];
    for (let d = startDay; d <= endDay; d++) {
      days.push(d);
    }
    return days;
  }, [selectedDay, daysInMonth]);

  // Upcoming Dues & Collections cards (matching right-bottom pastel cards in reference screenshot)
  const upcomingCards = useMemo(() => {
    type CardTone = 'lavender' | 'amber' | 'sky' | 'mint';
    const list: Array<{
      id: string;
      title: string;
      subtitle: string;
      badge: string;
      tone: CardTone;
      action: () => void;
    }> = [];

    // 1. Open Customer To Collect balances
    if (dueFilter === 'all' || dueFilter === 'collect') {
      parties
        .filter((p) => p.balance > 0)
        .slice(0, 3)
        .forEach((p) => {
          list.push({
            id: `collect-${p.id}`,
            title: p.name,
            subtitle: p.phone ? `Customer Khata · ${p.phone}` : 'Customer To Collect (Udhaar)',
            badge: `${formatINR(p.balance, false)} Due`,
            tone: 'lavender',
            action: () => onNavigate('parties'),
          });
        });
    }

    // 2. Unpaid / Partial Invoices
    if (dueFilter === 'all' || dueFilter === 'collect') {
      invoices
        .filter((inv) => inv.status !== 'paid')
        .slice(0, 2)
        .forEach((inv) => {
          list.push({
            id: `inv-${inv.id}`,
            title: `${inv.invoiceNumber} · ${inv.partyName}`,
            subtitle: `${inv.date} · ${inv.status === 'partial' ? 'Partial balance left' : 'Payment pending'}`,
            badge: formatINR(inv.balanceDue || inv.grandTotal, false),
            tone: 'amber',
            action: () => onPreviewInvoice(inv),
          });
        });
    }

    // 3. Supplier To Pay balances
    if (dueFilter === 'all' || dueFilter === 'pay') {
      parties
        .filter((p) => p.balance < 0)
        .slice(0, 2)
        .forEach((p) => {
          list.push({
            id: `pay-${p.id}`,
            title: p.name,
            subtitle: 'Supplier Payable · Khata',
            badge: `Pay ${formatINR(Math.abs(p.balance), false)}`,
            tone: 'sky',
            action: () => onNavigate('parties'),
          });
        });
    }

    // 4. Low stock alert
    if (dueFilter === 'all' && kpis.lowStockItems.length > 0) {
      const low = kpis.lowStockItems[0];
      list.push({
        id: `low-${low.id}`,
        title: `Low Stock: ${low.name}`,
        subtitle: `Only ${low.stockQty} ${low.unit} remaining (Alert <= ${low.lowStockAlert})`,
        badge: 'Restock',
        tone: 'amber',
        action: () => onNavigate('inventory'),
      });
    }

    // 5. Active subscription auto-debit card
    if (dueFilter === 'all' && business.activePlan !== 'trial') {
      const planLabel = BOREBILL_PLANS[business.activePlan].name;
      const amt = calculatePlanPrice(business.activePlan, business.billingCycle).payableAmount;
      list.push({
        id: 'autopay-renewal',
        title: `Billora ${planLabel} (${business.billingCycle})`,
        subtitle: business.nextDebitDate
          ? `Next UPI Auto-Debit · ${business.nextDebitDate}`
          : `Active via ${MERCHANT_UPI_ID}`,
        badge: formatINR(amt, false),
        tone: 'mint',
        action: onOpenUpgrade,
      });
    }

    return list.slice(0, 4);
  }, [
    parties,
    invoices,
    dueFilter,
    kpis.lowStockItems,
    business.activePlan,
    business.billingCycle,
    business.nextDebitDate,
    onNavigate,
    onPreviewInvoice,
    onOpenUpgrade,
  ]);

  const handleStepMonth = (delta: number) => {
    const next = new Date(selectedYear, selectedMonth + delta, 1);
    setSelectedYear(next.getFullYear());
    setSelectedMonth(next.getMonth());
    setSelectedDay(1);
  };

  const cycleStatusFilter = () => {
    const order: Array<'all' | 'paid' | 'partial' | 'unpaid'> = [
      'all',
      'paid',
      'partial',
      'unpaid',
    ];
    const next = order[(order.indexOf(statusFilter) + 1) % order.length];
    setStatusFilter(next);
  };

  const getInvoicePillStyle = (inv: Invoice) => {
    if (inv.status === 'paid' && inv.invoiceType === 'pos_receipt') {
      return {
        bg: 'bg-[#DDD8FE] hover:bg-[#D1C9FE]',
        iconColor: 'text-[#5643E8]',
        label: 'POS Bill',
      };
    }
    if (inv.status === 'paid') {
      return {
        bg: 'bg-[#CCF5DF] hover:bg-[#BAEED3]',
        iconColor: 'text-[#15803D]',
        label: 'Paid Invoice',
      };
    }
    if (inv.status === 'partial') {
      return {
        bg: 'bg-[#FCE7C7] hover:bg-[#FADBB0]',
        iconColor: 'text-[#B45309]',
        label: 'Partial Due',
      };
    }
    return {
      bg: 'bg-[#FDDAD7] hover:bg-[#FBC9C5]',
      iconColor: 'text-[#DC2626]',
      label: 'Unpaid Bill',
    };
  };

  const getUpcomingCardTone = (tone: 'lavender' | 'amber' | 'sky' | 'mint') => {
    switch (tone) {
      case 'lavender':
        return 'bg-[#DFD7FE] hover:bg-[#D5CAFD] text-[#1E1B4B]';
      case 'amber':
        return 'bg-[#FCE8C8] hover:bg-[#FADDB2] text-[#451A03]';
      case 'sky':
        return 'bg-[#D7F0FF] hover:bg-[#C6E8FF] text-[#0C4A6E]';
      case 'mint':
        return 'bg-[#D2F6E2] hover:bg-[#C0F0D5] text-[#064E3B]';
    }
  };

  return (
    <div className="space-y-5">
      {/* SUBTLE MINIMALIST KPI METRICS STRIP (Clean Apple/Linear rhythm) */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <button
          type="button"
          onClick={() => onNavigate('parties')}
          className="group bg-[#FAFAFB] hover:bg-[#F2FBF5] border border-[#ECEEF2] hover:border-[#C6EED3] rounded-2xl px-4 py-3.5 text-left transition-colors"
        >
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#6B7280]">
              <span className="w-2 h-2 rounded-full bg-emerald-500" />
              To Collect
            </span>
            <span className="text-[11px] font-medium text-[#9CA3AF] group-hover:text-emerald-700">
              {parties.filter((p) => p.balance > 0).length} parties
            </span>
          </div>
          <p className="mt-1.5 text-xl font-bold font-mono tabular-nums text-[#111827] tracking-tight">
            {formatINR(kpis.toCollect)}
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('parties')}
          className="group bg-[#FAFAFB] hover:bg-[#FFF5F5] border border-[#ECEEF2] hover:border-[#FED7D7] rounded-2xl px-4 py-3.5 text-left transition-colors"
        >
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#6B7280]">
              <span className="w-2 h-2 rounded-full bg-rose-500" />
              To Pay
            </span>
            <span className="text-[11px] font-medium text-[#9CA3AF] group-hover:text-rose-700">
              {parties.filter((p) => p.balance < 0).length} suppliers
            </span>
          </div>
          <p className="mt-1.5 text-xl font-bold font-mono tabular-nums text-[#111827] tracking-tight">
            {formatINR(kpis.toPay)}
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('invoices')}
          className="group bg-[#FAFAFB] hover:bg-[#F5F3FF] border border-[#ECEEF2] hover:border-[#DDD6FE] rounded-2xl px-4 py-3.5 text-left transition-colors"
        >
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#6B7280]">
              <span className="w-2 h-2 rounded-full bg-[#5643E8]" />
              Total Sales
            </span>
            <span className="text-[11px] font-medium text-[#9CA3AF] group-hover:text-[#4C3CCE]">
              {invoices.length} bills
            </span>
          </div>
          <p className="mt-1.5 text-xl font-bold font-mono tabular-nums text-[#111827] tracking-tight">
            {formatINR(kpis.totalSales)}
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('inventory')}
          className="group bg-[#FAFAFB] hover:bg-[#F0F9FF] border border-[#ECEEF2] hover:border-[#BAE6FD] rounded-2xl px-4 py-3.5 text-left transition-colors"
        >
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#6B7280]">
              <span className="w-2 h-2 rounded-full bg-sky-500" />
              Stock Value
            </span>
            <span className="text-[11px] font-medium text-[#9CA3AF] group-hover:text-sky-700">
              {items.length} items
            </span>
          </div>
          <p className="mt-1.5 text-xl font-bold font-mono tabular-nums text-[#111827] tracking-tight">
            {formatINR(kpis.stockValue)}
          </p>
        </button>
      </div>

      {/* PRIMARY REFERENCE-MATCHED 2-COLUMN BILLING ACTIVITY CALENDAR + MINI CALENDAR & UPCOMING DUES */}
      <div className="grid grid-cols-1 xl:grid-cols-12 border border-[#ECEEF2] rounded-2xl bg-white overflow-hidden">
        {/* LEFT 8 COLUMNS: BILLING ACTIVITY CALENDAR */}
        <section
          aria-label="Billing activity calendar"
          className="xl:col-span-8 xl:border-r border-[#ECEEF2] flex flex-col"
        >
          {/* Header Row */}
          <div className="px-5 py-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <h2 className="text-[17px] font-semibold tracking-tight text-[#111827]">
                Billing Activity Calendar
              </h2>
              {statusFilter !== 'all' && (
                <span className="text-[11px] font-medium px-2 py-0.5 rounded-full bg-[#F3F4F6] text-[#374151] capitalize">
                  {statusFilter}
                </span>
              )}
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={cycleStatusFilter}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-[#ECEEF2] bg-white hover:bg-[#F7F7F8] text-xs font-medium text-[#374151] transition-colors"
                title="Cycle bill filter (All / Paid / Partial / Unpaid)"
              >
                <SlidersHorizontal className="w-3.5 h-3.5 text-[#6B7280]" />
                <span>Filter</span>
                <span className="w-4 h-4 rounded-full bg-[#111827] text-white text-[10px] font-semibold inline-flex items-center justify-center">
                  {statusFilter === 'all' ? 1 : 2}
                </span>
              </button>

              <button
                type="button"
                onClick={() => onOpenManualData('sale')}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-[#111827] hover:bg-[#374151] text-white text-xs font-medium transition-colors"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add Bill</span>
              </button>
            </div>
          </div>

          {/* Horizontal Month Selector Strip (Exact black active pill + light gray inactive pills) */}
          <div className="px-5 pb-4 flex items-center gap-1.5 border-b border-[#F3F4F6]">
            <button
              type="button"
              onClick={() => handleStepMonth(-1)}
              aria-label="Previous month"
              className="w-7 h-7 rounded-full border border-[#ECEEF2] bg-white hover:bg-[#F5F5F7] text-[#6B7280] flex items-center justify-center shrink-0 transition-colors"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
            </button>

            <div className="flex-1 flex items-center gap-1.5 overflow-x-auto no-scrollbar py-0.5">
              {monthWindow.map((m) => {
                const isActive = m.monthIndex === selectedMonth;
                return (
                  <button
                    key={m.label}
                    type="button"
                    onClick={() => {
                      setSelectedMonth(m.monthIndex);
                      setSelectedDay(1);
                    }}
                    className={`flex-1 min-w-[60px] py-1.5 px-3 rounded-xl text-xs font-medium text-center transition-all whitespace-nowrap ${
                      isActive
                        ? 'bg-[#111827] text-white shadow-xs'
                        : 'bg-[#F5F5F7] text-[#6B7280] hover:bg-[#EAECEF] hover:text-[#111827]'
                    }`}
                  >
                    {m.label}
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              onClick={() => handleStepMonth(1)}
              aria-label="Next month"
              className="w-7 h-7 rounded-full border border-[#ECEEF2] bg-white hover:bg-[#F5F5F7] text-[#6B7280] flex items-center justify-center shrink-0 transition-colors"
            >
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* Day-by-Day Horizontal Activity Rows (Exact match to rows 1..9 with pastel rounded cards) */}
          <div className="divide-y divide-[#F3F4F6] flex-1">
            {visibleTimelineDays.map((dayNum) => {
              const dayBills = monthInvoicesByDay.get(dayNum) || [];
              const isSelected = dayNum === Math.min(selectedDay, daysInMonth);
              const dateObj = new Date(selectedYear, selectedMonth, dayNum);
              const isSunday = dateObj.getDay() === 0;

              return (
                <div
                  key={dayNum}
                  onClick={() => setSelectedDay(dayNum)}
                  className={`px-5 py-3 flex items-center gap-4 min-h-[60px] cursor-pointer transition-colors ${
                    isSelected ? 'bg-[#FAFAFC]' : 'hover:bg-[#FAFAFB]'
                  }`}
                >
                  {/* Day Number Gutter */}
                  <div className="w-8 flex items-center justify-center shrink-0">
                    <span
                      className={`w-7 h-7 rounded-full text-xs font-semibold tabular-nums flex items-center justify-center transition-colors ${
                        isSelected
                          ? 'bg-[#111827] text-white'
                          : 'text-[#6B7280]'
                      }`}
                    >
                      {dayNum}
                    </span>
                  </div>

                  {/* Pastel Event Cards Lane */}
                  <div className="flex-1 min-w-0 flex flex-wrap items-center gap-2.5">
                    {dayBills.length === 0 ? (
                      <div className="flex items-center justify-between w-full gap-2">
                        <span className="text-xs text-[#9CA3AF]">
                          {isSunday ? 'Sunday · No bills yet.' : 'No bills recorded.'}
                        </span>
                        {isSelected && (
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                onOpenCreateInvoice();
                              }}
                              className="px-2.5 py-1 rounded-lg bg-[#DDD8FE] hover:bg-[#CFC8FD] text-[#312E81] text-[11px] font-semibold transition-colors"
                            >
                              + Create Bill
                            </button>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                onOpenScanQr();
                              }}
                              className="px-2.5 py-1 rounded-lg bg-[#CCF5DF] hover:bg-[#B8EED2] text-[#065F46] text-[11px] font-semibold transition-colors"
                            >
                              Scan QR
                            </button>
                          </div>
                        )}
                      </div>
                    ) : (
                      dayBills.map((inv) => {
                        const style = getInvoicePillStyle(inv);
                        return (
                          <button
                            key={inv.id}
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onPreviewInvoice(inv);
                            }}
                            className={`inline-flex items-center gap-2.5 pl-2 pr-3.5 py-1.5 rounded-xl transition-colors text-left max-w-[240px] ${style.bg}`}
                          >
                            <span
                              className={`w-7 h-7 rounded-full bg-white flex items-center justify-center shrink-0 shadow-[0_1px_2px_rgba(0,0,0,0.05)] ${style.iconColor}`}
                            >
                              {inv.invoiceType === 'pos_receipt' ? (
                                <Receipt className="w-3.5 h-3.5" />
                              ) : inv.status === 'paid' ? (
                                <CheckCircle2 className="w-3.5 h-3.5" />
                              ) : (
                                <Clock3 className="w-3.5 h-3.5" />
                              )}
                            </span>
                            <span className="min-w-0">
                              <span className="block text-xs font-semibold text-[#111827] truncate">
                                {inv.partyName}
                              </span>
                              <span className="block text-[11px] font-mono text-[#4B5563] tabular-nums truncate">
                                {formatINR(inv.grandTotal, false)} · {inv.invoiceNumber}
                              </span>
                            </span>
                          </button>
                        );
                      })
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* RIGHT 4 COLUMNS: MINI MONTH CALENDAR + UPCOMING DUES & COLLECTIONS */}
        <aside className="xl:col-span-4 flex flex-col divide-y divide-[#ECEEF2] bg-white">
          {/* 1. Mini Month Calendar */}
          <div className="p-5 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleStepMonth(-1)}
                  aria-label="Previous calendar month"
                  className="p-1 text-[#6B7280] hover:text-[#111827] rounded-lg hover:bg-[#F5F5F7]"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <span className="text-sm font-semibold text-[#111827]">
                  {MONTH_LABELS[selectedMonth]} {selectedYear}
                </span>
                <button
                  type="button"
                  onClick={() => handleStepMonth(1)}
                  aria-label="Next calendar month"
                  className="p-1 text-[#6B7280] hover:text-[#111827] rounded-lg hover:bg-[#F5F5F7]"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
              <button
                type="button"
                onClick={() => {
                  setSelectedYear(now.getFullYear());
                  setSelectedMonth(now.getMonth());
                  setSelectedDay(now.getDate());
                }}
                className="px-2.5 py-1 rounded-lg border border-[#ECEEF2] text-[11px] font-medium text-[#374151] hover:bg-[#F5F5F7]"
              >
                Today
              </button>
            </div>

            {/* Weekday Header */}
            <div className="grid grid-cols-7 text-center text-[11px] font-medium text-[#9CA3AF]">
              {WEEKDAY_HEADERS.map((wd) => (
                <span key={wd} className="py-1">
                  {wd}
                </span>
              ))}
            </div>

            {/* Calendar Day Grid */}
            <div className="grid grid-cols-7 gap-y-1.5 text-center">
              {miniCalendarCells.map((cell, idx) => {
                const isSelected = cell.inMonth && cell.day === Math.min(selectedDay, daysInMonth);
                const dots = cell.inMonth ? calendarDayDots.get(cell.day) : undefined;
                return (
                  <button
                    key={`${cell.inMonth ? 'm' : 'o'}-${idx}`}
                    type="button"
                    disabled={!cell.inMonth}
                    onClick={() => cell.inMonth && setSelectedDay(cell.day)}
                    className={`mx-auto w-9 h-9 rounded-full flex flex-col items-center justify-center transition-colors ${
                      !cell.inMonth
                        ? 'text-[#D1D5DB] cursor-default'
                        : isSelected
                          ? 'bg-[#111827] text-white font-semibold'
                          : 'text-[#111827] hover:bg-[#F5F5F7] font-medium'
                    }`}
                  >
                    <span className="text-xs tabular-nums leading-none">{cell.day}</span>
                    <span className="flex items-center gap-0.5 mt-1 h-1">
                      {dots && dots.paid > 0 && (
                        <span
                          className={`w-1 h-1 rounded-full ${
                            isSelected ? 'bg-emerald-300' : 'bg-emerald-500'
                          }`}
                        />
                      )}
                      {dots && dots.unpaid > 0 && (
                        <span
                          className={`w-1 h-1 rounded-full ${
                            isSelected ? 'bg-rose-300' : 'bg-rose-500'
                          }`}
                        />
                      )}
                      {dots && dots.pos > 0 && (
                        <span
                          className={`w-1 h-1 rounded-full ${
                            isSelected ? 'bg-indigo-300' : 'bg-[#5643E8]'
                          }`}
                        />
                      )}
                    </span>
                  </button>
                );
              })}
            </div>

            {/* Bottom Summary Legend (Exact match to Present / Absent / Events) */}
            <div className="pt-2 border-t border-[#F3F4F6] flex items-center justify-between gap-2 text-[11px] font-medium text-[#4B5563]">
              <span className="inline-flex items-center gap-1">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                Paid
                <span className="px-1.5 py-0.5 rounded-md bg-[#F3F4F6] font-mono text-[#111827]">
                  {kpis.paidCount}
                </span>
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="w-1.5 h-1.5 rounded-full bg-rose-500" />
                Unpaid
                <span className="px-1.5 py-0.5 rounded-md bg-[#F3F4F6] font-mono text-[#111827]">
                  {kpis.unpaidCount}
                </span>
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="w-1.5 h-1.5 rounded-full bg-[#5643E8]" />
                Bills
                <span className="px-1.5 py-0.5 rounded-md bg-[#F3F4F6] font-mono text-[#111827]">
                  {invoices.length}
                </span>
              </span>
            </div>
          </div>

          {/* 2. Upcoming Dues & Collections (Exact match to pastel stacked Upcoming events cards!) */}
          <div className="p-5 space-y-3.5 flex-1">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-[#111827]">Upcoming Dues &amp; Actions</h3>
              <button
                type="button"
                onClick={() =>
                  setDueFilter((prev) =>
                    prev === 'all' ? 'collect' : prev === 'collect' ? 'pay' : 'all'
                  )
                }
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-[#ECEEF2] bg-white hover:bg-[#F5F5F7] text-[11px] font-medium text-[#374151]"
              >
                <SlidersHorizontal className="w-3 h-3 text-[#6B7280]" />
                <span className="capitalize">{dueFilter === 'all' ? 'Filter' : dueFilter}</span>
              </button>
            </div>

            <div className="space-y-2.5">
              {upcomingCards.length === 0 ? (
                <div className="rounded-2xl bg-[#F5F3FF] p-4 space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="text-xs font-semibold text-[#1E1B4B]">
                        All Khata Dues Settled
                      </p>
                      <p className="text-[11px] text-[#4C1D95]/80 mt-0.5">
                        Add a customer balance, product stock, or scan a QR to begin tracking.
                      </p>
                    </div>
                    <span className="px-2 py-0.5 rounded-lg bg-white text-[10px] font-semibold text-[#4C3CCE] shrink-0">
                      Ready
                    </span>
                  </div>
                  <div className="flex items-center gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => onOpenManualData('party')}
                      className="px-3 py-1.5 rounded-lg bg-[#111827] text-white text-[11px] font-medium hover:bg-[#374151]"
                    >
                      + Add Party
                    </button>
                    <button
                      type="button"
                      onClick={() => onOpenManualData('item')}
                      className="px-3 py-1.5 rounded-lg bg-white text-[#111827] text-[11px] font-medium hover:bg-[#F5F5F7]"
                    >
                      + Add Stock
                    </button>
                  </div>
                </div>
              ) : (
                upcomingCards.map((card) => (
                  <button
                    key={card.id}
                    type="button"
                    onClick={card.action}
                    className={`w-full rounded-2xl p-3.5 text-left transition-colors ${getUpcomingCardTone(card.tone)}`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-xs font-semibold truncate">{card.title}</p>
                        <p className="text-[11px] opacity-75 mt-0.5 truncate">{card.subtitle}</p>
                      </div>
                      <span className="px-2 py-0.5 rounded-lg bg-white/90 text-[#111827] text-[10px] font-semibold font-mono whitespace-nowrap shrink-0 shadow-[0_1px_2px_rgba(0,0,0,0.04)]">
                        {card.badge}
                      </span>
                    </div>
                  </button>
                ))
              )}
            </div>
          </div>
        </aside>
      </div>

      {/* LOWER ROW: SALES OVERVIEW GRAPH + QUICK COUNTER & HARDWARE STRIP */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        <div className="xl:col-span-8">
          <RevenueCharts invoices={invoices} />
        </div>

        <div className="xl:col-span-4 space-y-4">
          {/* Quick Manual Entry & Direct QR Actions */}
          <section className="bg-white border border-[#ECEEF2] rounded-2xl p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-[#6B7280]">
                Quick Counter Actions
              </h3>
              <span className="text-[11px] font-mono text-[#9CA3AF]">
                {usage.invoicesCreated} bills · {usage.barcodesScanned} scans
              </span>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => onOpenManualData('item')}
                className="flex items-center gap-2 p-2.5 rounded-xl bg-[#F5F5F7] hover:bg-[#EAECEF] text-left transition-colors"
              >
                <Boxes className="w-4 h-4 text-[#5643E8] shrink-0" />
                <span className="text-xs font-semibold text-[#111827] truncate">Add Product</span>
              </button>
              <button
                type="button"
                onClick={() => onOpenManualData('party')}
                className="flex items-center gap-2 p-2.5 rounded-xl bg-[#F5F5F7] hover:bg-[#EAECEF] text-left transition-colors"
              >
                <Users className="w-4 h-4 text-emerald-700 shrink-0" />
                <span className="text-xs font-semibold text-[#111827] truncate">Add Khata</span>
              </button>
              <button
                type="button"
                onClick={onOpenScanQr}
                className="flex items-center gap-2 p-2.5 rounded-xl bg-[#F5F5F7] hover:bg-[#EAECEF] text-left transition-colors"
              >
                <QrCode className="w-4 h-4 text-[#111827] shrink-0" />
                <span className="text-xs font-semibold text-[#111827] truncate">Scan QR</span>
              </button>
              <button
                type="button"
                onClick={() => onNavigate('bill-designer')}
                className="flex items-center gap-2 p-2.5 rounded-xl bg-[#F5F5F7] hover:bg-[#EAECEF] text-left transition-colors"
              >
                <FileText className="w-4 h-4 text-[#EF6820] shrink-0" />
                <span className="text-xs font-semibold text-[#111827] truncate">Canva Bill</span>
              </button>
            </div>
          </section>

          {/* Compact Hardware + GST + Phone App Panel */}
          <section className="bg-white border border-[#ECEEF2] rounded-2xl divide-y divide-[#F3F4F6] overflow-hidden">
            <div className="px-4 py-3 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5 min-w-0">
                <ScanBarcode className="w-4 h-4 text-[#6B7280] shrink-0" />
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-[#111827] truncate">Barcode Scanner</p>
                  <p className="text-[11px] text-[#6B7280] truncate">
                    {connectedScanner ? connectedScanner.name : 'HID Ready · USB / BLE'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                data-testid="dashboard-connect-scanner-btn"
                aria-label="Connect Barcode and QR Scanner Hardware"
                onClick={onOpenScannerConnect}
                className="px-2.5 py-1 rounded-lg border border-[#ECEEF2] text-[11px] font-medium text-[#374151] hover:bg-[#F5F5F7] shrink-0"
              >
                {connectedScanner ? 'Ready' : 'Connect'}
              </button>
            </div>

            <div className="px-4 py-3 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5 min-w-0">
                <Printer className="w-4 h-4 text-[#6B7280] shrink-0" />
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-[#111827] truncate">Thermal / A4 Printer</p>
                  <p className="text-[11px] text-[#6B7280] truncate">
                    {connectedPrinter ? connectedPrinter.name : 'Web Print · 80mm / A4'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                data-testid="dashboard-connect-printer-btn"
                aria-label="Connect Thermal or A4 Printer Hardware"
                onClick={onOpenPrinterConnect}
                className="px-2.5 py-1 rounded-lg border border-[#ECEEF2] text-[11px] font-medium text-[#374151] hover:bg-[#F5F5F7] shrink-0"
              >
                {connectedPrinter ? 'Manage' : 'Connect'}
              </button>
            </div>

            <div className="px-4 py-3 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5 min-w-0">
                {business.gstVerified ? (
                  <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
                ) : (
                  <Lock className="w-4 h-4 text-amber-600 shrink-0" />
                )}
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-[#111827] truncate">Govt GST Portal</p>
                  <p className="text-[11px] text-[#6B7280] truncate font-mono">
                    {business.gstVerified ? business.gstin : 'Unverified · 0% Raw Mode'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={onOpenGstVerify}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold shrink-0 ${
                  business.gstVerified
                    ? 'bg-emerald-50 text-emerald-700'
                    : 'bg-[#111827] text-white hover:bg-[#374151]'
                }`}
              >
                {business.gstVerified ? 'Verified' : 'Verify GST'}
              </button>
            </div>

            <div className="p-3.5 bg-[#FAFAFC] flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <Smartphone className="w-4 h-4 text-[#111827] shrink-0" />
                <span className="text-xs font-medium text-[#374151] truncate">
                  Install on Phone &amp; PC
                </span>
              </div>
              <PWAInstallButton className="!py-1.5 !px-3 !text-[11px] !rounded-lg !bg-[#111827] hover:!bg-[#374151] !text-white !border-0 shrink-0" />
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}

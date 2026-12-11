import type { AutopayPayment, BusinessProfile, UsageMetrics } from '../types/borebill';
import { BOREBILL_PLANS, calculatePlanPrice, formatINR, isBillingDue } from './billing';

export type AdminPeriodFilter = 'all' | 'month' | 'week' | 'today';

export interface TenantHealthRow {
  tenant: BusinessProfile;
  recurringValue: number;
  healthScore: number;
  riskTone: 'lime' | 'indigo' | 'crimson';
  filledBars: number;
  dueNow: boolean;
  statusLabel: string;
}

export interface AdminAnalyticsSummary {
  verifiedRevenue: number;
  pendingRevenue: number;
  totalTrackedRevenue: number;
  collectionRatePct: number;
  activeMandates: number;
  pendingCount: number;
  revokedOrRefundedCount: number;
  activeShopsCount: number;
  suspendedCount: number;
  overdueCount: number;
  autoDebitEnabledCount: number;
  monthlyRecurringRunRate: number;
  donutSegments: {
    label: string;
    value: number;
    count: number;
    color: string;
  }[];
  tenantRows: TenantHealthRow[];
}

function isWithinPeriod(dateStr: string | undefined, period: AdminPeriodFilter): boolean {
  if (period === 'all' || !dateStr) return true;
  const parsed = new Date(dateStr);
  if (Number.isNaN(parsed.getTime())) return true;
  const now = new Date();
  const diffDays = (now.getTime() - parsed.getTime()) / (1000 * 60 * 60 * 24);
  if (period === 'today') return diffDays <= 1.2;
  if (period === 'week') return diffDays <= 7.5;
  if (period === 'month') return diffDays <= 31.5;
  return true;
}

export function computeAdminAnalytics(
  payments: AutopayPayment[],
  tenants: BusinessProfile[],
  period: AdminPeriodFilter = 'all'
): AdminAnalyticsSummary {
  const scopedPayments = payments.filter((p) => isWithinPeriod(p.createdAt, period));

  const verifiedRevenue = scopedPayments
    .filter((p) => p.status === 'verified')
    .reduce((sum, p) => sum + p.amount, 0);
  const pendingRevenue = scopedPayments
    .filter((p) => p.status === 'pending')
    .reduce((sum, p) => sum + p.amount, 0);
  const otherRevenue = scopedPayments
    .filter((p) => p.status === 'revoked' || p.status === 'refunded')
    .reduce((sum, p) => sum + p.amount, 0);
  const totalTrackedRevenue = verifiedRevenue + pendingRevenue;

  const activeMandates = scopedPayments.filter((p) => p.status === 'verified').length;
  const pendingCount = scopedPayments.filter((p) => p.status === 'pending').length;
  const revokedOrRefundedCount = scopedPayments.filter(
    (p) => p.status === 'revoked' || p.status === 'refunded'
  ).length;

  const suspendedCount = tenants.filter((t) => t.accessSuspended).length;
  const overdueCount = tenants.filter(
    (t) => t.billingOverdue || (t.activePlan !== 'trial' && isBillingDue(t.nextDebitDate))
  ).length;
  const activeShopsCount = tenants.filter(
    (t) => !t.accessSuspended && t.autopayStatus === 'active' && t.activePlan !== 'trial'
  ).length;
  const autoDebitEnabledCount = tenants.filter(
    (t) => t.autoDebitEnabled !== false && t.autopayStatus === 'active' && !t.accessSuspended
  ).length;

  const totalMandates = activeMandates + pendingCount + revokedOrRefundedCount;
  const collectionRatePct =
    totalMandates > 0
      ? Math.round((activeMandates / totalMandates) * 100)
      : activeShopsCount > 0
        ? 100
        : 0;

  let monthlyRecurringRunRate = 0;

  const tenantRows: TenantHealthRow[] = tenants.map((tenant) => {
    const paidPlan = tenant.activePlan === 'trial' ? 'starter' : tenant.activePlan;
    const recurringValue = calculatePlanPrice(paidPlan, tenant.billingCycle).payableAmount;
    if (!tenant.accessSuspended && tenant.autopayStatus === 'active' && tenant.activePlan !== 'trial') {
      monthlyRecurringRunRate +=
        tenant.billingCycle === 'yearly' ? Math.round(recurringValue / 12) : recurringValue;
    }

    const dueNow = tenant.activePlan !== 'trial' && isBillingDue(tenant.nextDebitDate);
    let healthScore = 88;
    let riskTone: 'lime' | 'indigo' | 'crimson' = 'lime';
    let statusLabel = 'Active Auto-Debit';

    if (tenant.accessSuspended) {
      healthScore = 18;
      riskTone = 'crimson';
      statusLabel = 'Stopped (Unpaid)';
    } else if (tenant.billingOverdue || dueNow) {
      healthScore = 44;
      riskTone = 'crimson';
      statusLabel = tenant.billingOverdue ? 'Overdue' : 'Bill Due Now';
    } else if (tenant.autopayStatus === 'pending' || tenant.activePlan === 'trial') {
      healthScore = 62;
      riskTone = 'indigo';
      statusLabel = tenant.autopayStatus === 'pending' ? 'Pending UTR' : 'Trial / Locked';
    } else {
      healthScore = tenant.gstVerified ? 96 : 86;
      riskTone = 'lime';
      statusLabel = 'Active Auto-Debit';
    }

    const filledBars = Math.max(2, Math.min(10, Math.round(healthScore / 10)));

    return {
      tenant,
      recurringValue,
      healthScore,
      riskTone,
      filledBars,
      dueNow,
      statusLabel,
    };
  });

  const donutSegments = [
    {
      label: 'Verified UPI',
      value: verifiedRevenue,
      count: activeMandates,
      color: '#A8F51E',
    },
    {
      label: 'Pending UTR',
      value: pendingRevenue,
      count: pendingCount,
      color: '#5B4CFF',
    },
    {
      label: 'Paused / Refunded',
      value: otherRevenue,
      count: revokedOrRefundedCount,
      color: '#C7C5FF',
    },
  ];

  return {
    verifiedRevenue,
    pendingRevenue,
    totalTrackedRevenue,
    collectionRatePct,
    activeMandates,
    pendingCount,
    revokedOrRefundedCount,
    activeShopsCount,
    suspendedCount,
    overdueCount,
    autoDebitEnabledCount,
    monthlyRecurringRunRate,
    donutSegments,
    tenantRows,
  };
}

export function answerAdminQuery(
  rawQuery: string,
  payments: AutopayPayment[],
  tenants: BusinessProfile[],
  usage: UsageMetrics
): string {
  const q = rawQuery.trim().toLowerCase();
  const summary = computeAdminAnalytics(payments, tenants, 'all');

  if (!q || q.includes('pro analysis') || q.includes('summary') || q.includes('audit') || q.includes('health')) {
    return [
      `Platform Snapshot: ${formatINR(summary.verifiedRevenue, false)} verified across ${summary.activeMandates} UPI mandate(s) (${summary.collectionRatePct}% verified rate).`,
      `${summary.pendingCount} mandate(s) pending UTR check (${formatINR(summary.pendingRevenue, false)}), ${summary.activeShopsCount}/${tenants.length} active shops, ${summary.overdueCount} due/overdue, ${summary.suspendedCount} stopped.`,
      `Workspace activity: ${usage.invoicesCreated} bills created, ${usage.barcodesScanned} scans, ${usage.billsPrinted} prints.`,
    ].join(' ');
  }

  if (q.includes('pending') || q.includes('utr') || q.includes('approve')) {
    const pendingList = payments.filter((p) => p.status === 'pending');
    if (pendingList.length === 0) {
      return 'No pending UTR settlements right now. All submitted UPI Autopay mandates have been processed.';
    }
    const names = pendingList
      .slice(0, 3)
      .map((p) => `${p.businessName} (${formatINR(p.amount, false)}, UTR ${p.utrNumber})`)
      .join('; ');
    return `${pendingList.length} pending settlement(s) totaling ${formatINR(summary.pendingRevenue, false)}: ${names}.`;
  }

  if (q.includes('overdue') || q.includes('stop') || q.includes('suspend') || q.includes('unpaid')) {
    const flagged = summary.tenantRows.filter(
      (r) => r.tenant.accessSuspended || r.tenant.billingOverdue || r.dueNow
    );
    if (flagged.length === 0) {
      return 'All monitored businesses are currently paid up-to-date with zero suspended or overdue shops.';
    }
    return `${flagged.length} business(es) need attention: ${flagged
      .slice(0, 4)
      .map((r) => `${r.tenant.businessName} (${r.statusLabel})`)
      .join(', ')}.`;
  }

  if (q.includes('revenue') || q.includes('income') || q.includes('mrr') || q.includes('money')) {
    return `Verified UPI revenue to 9265964077@junio is ${formatINR(summary.verifiedRevenue, false)} with ${formatINR(summary.pendingRevenue, false)} pending and an estimated monthly run-rate of ${formatINR(summary.monthlyRecurringRunRate, false)}/mo.`;
  }

  if (q.includes('top') || q.includes('merchant') || q.includes('shop') || q.includes('business')) {
    if (summary.tenantRows.length === 0) {
      return 'No registered businesses yet. New shops appear here automatically as soon as they sign up or submit a plan.';
    }
    const sorted = [...summary.tenantRows].sort((a, b) => b.recurringValue - a.recurringValue);
    return `Top businesses by plan value: ${sorted
      .slice(0, 3)
      .map(
        (r) =>
          `${r.tenant.businessName} (${BOREBILL_PLANS[r.tenant.activePlan === 'trial' ? 'starter' : r.tenant.activePlan].name} · ${formatINR(r.recurringValue, false)})`
      )
      .join(', ')}.`;
  }

  return `Live Billora overview for "${rawQuery.trim()}": ${tenants.length} businesses, ${formatINR(summary.verifiedRevenue, false)} verified UPI revenue, ${summary.pendingCount} pending UTR(s), and ${usage.invoicesCreated} bills generated.`;
}

export function buildAdminCsvReport(
  payments: AutopayPayment[],
  tenants: BusinessProfile[]
): string {
  const esc = (v: string | number | boolean | undefined) =>
    `"${String(v ?? '').replace(/"/g, '""')}"`;

  const lines: string[] = [
    'SECTION,BUSINESS_NAME,EMAIL,PLAN,CYCLE,AMOUNT_INR,STATUS,UPI_OR_GSTIN,UTR_OR_NEXT_DEBIT',
  ];

  for (const p of payments) {
    lines.push(
      [
        'UPI_PAYMENT',
        p.businessName,
        p.customerEmail,
        p.planId,
        p.billingCycle,
        p.amount,
        p.status,
        p.payerUpiId,
        p.utrNumber,
      ]
        .map(esc)
        .join(',')
    );
  }

  for (const t of tenants) {
    const paidPlan = t.activePlan === 'trial' ? 'starter' : t.activePlan;
    const price = calculatePlanPrice(paidPlan, t.billingCycle).payableAmount;
    lines.push(
      [
        'BUSINESS_TENANT',
        t.businessName,
        t.email,
        t.activePlan,
        t.billingCycle,
        price,
        t.accessSuspended ? 'SUSPENDED' : t.autopayStatus.toUpperCase(),
        t.gstin || 'NO_GSTIN',
        t.nextDebitDate || 'PENDING',
      ]
        .map(esc)
        .join(',')
    );
  }

  return lines.join('\n');
}

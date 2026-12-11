import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  Ban,
  BarChart3,
  Calendar,
  CalendarClock,
  CheckCircle2,
  Cloud,
  CreditCard,
  Download,
  FileBarChart2,
  FileText,
  Filter,
  HelpCircle,
  LayoutDashboard,
  LayoutGrid,
  Lock,
  LogOut,
  Menu,
  Minus,
  Moon,
  PieChart,
  PlayCircle,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Send,
  Settings,
  ShieldAlert,
  SlidersHorizontal,
  Smartphone,
  Sun,
  Trash2,
  TrendingUp,
  Users,
  X,
  XCircle,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import type {
  AppRoute,
  AutopayPayment,
  BusinessProfile,
  PaymentStatus,
  UsageMetrics,
} from '../types/borebill';
import {
  ADMIN_EMAIL,
  BOREBILL_PLANS,
  MERCHANT_UPI_ID,
  calculatePlanPrice,
  formatINR,
} from '../utils/billing';
import {
  type AdminPeriodFilter,
  answerAdminQuery,
  buildAdminCsvReport,
  computeAdminAnalytics,
} from '../utils/adminAnalytics';
import { BilloraLogo } from './BilloraLogo';

type AdminSection =
  | 'dashboard'
  | 'analytics'
  | 'performance'
  | 'mandates'
  | 'merchants'
  | 'reports'
  | 'settings';

interface AdminDashboardViewProps {
  authUser: User | null;
  payments: AutopayPayment[];
  tenants: BusinessProfile[];
  usage: UsageMetrics;
  onSignInGoogle: () => Promise<void>;
  onRefreshCloud: () => Promise<void>;
  onUpdatePaymentStatus: (payment: AutopayPayment, status: PaymentStatus, note: string) => void;
  onToggleTenantSuspension: (tenant: BusinessProfile, suspend: boolean, reason?: string) => void;
  onDeductTenantMonthlyBill: (tenant: BusinessProfile) => void;
  onRunMonthlyBillingCycle: () => void;
  onResetAllData: () => void;
  onNavigate: (route: AppRoute) => void;
}

const PERIOD_LABELS: Record<AdminPeriodFilter, string> = {
  all: 'All Time',
  month: 'This Month',
  week: 'Last 7 Days',
  today: 'Today',
};

const SECTION_TITLES: Record<AdminSection, string> = {
  dashboard: 'Your Analytical Board',
  analytics: 'Revenue & Mandate Analytics',
  performance: 'Sales Performance & MRR',
  mandates: 'UPI Autopay & UTR Desk',
  merchants: 'Merchants & Access Control',
  reports: 'Platform Reports & Usage',
  settings: 'Admin Settings & Security',
};

function SegmentedRiskMeter({
  filled,
  tone,
}: {
  filled: number;
  tone: 'lime' | 'indigo' | 'crimson';
}) {
  const activeColor =
    tone === 'lime'
      ? 'bg-[#9AE812]'
      : tone === 'indigo'
        ? 'bg-[#5B4CFF]'
        : 'bg-[#EF4444]';
  return (
    <div className="inline-flex items-center gap-[3px]" aria-label={`Health ${filled} of 10`}>
      {Array.from({ length: 10 }).map((_, i) => (
        <span
          key={i}
          className={`w-[4px] h-3.5 rounded-full transition-colors ${
            i < filled ? activeColor : 'bg-slate-200'
          }`}
        />
      ))}
    </div>
  );
}

function SalesDonutChart({
  segments,
  centerValue,
  darkMode,
}: {
  segments: { label: string; value: number; count: number; color: string }[];
  centerValue: string;
  darkMode: boolean;
}) {
  const total = segments.reduce((s, seg) => s + seg.value, 0);
  const radius = 56;
  const circumference = 2 * Math.PI * radius;

  // Build cumulative stroke offsets; when empty show an inviting preview ring
  const effectiveSegments =
    total > 0
      ? segments
      : [
          { label: 'Verified UPI', value: 62, count: 0, color: '#A8F51E' },
          { label: 'Pending UTR', value: 28, count: 0, color: '#5B4CFF' },
          { label: 'Paused / Refunded', value: 10, count: 0, color: '#C9C7FF' },
        ];
  const effectiveTotal = effectiveSegments.reduce((s, seg) => s + seg.value, 0) || 1;

  let cumulativeFraction = 0;

  return (
    <div className="relative w-36 h-36 shrink-0 flex items-center justify-center">
      <svg viewBox="0 0 148 148" className="w-full h-full -rotate-90" aria-hidden="true">
        <circle
          cx="74"
          cy="74"
          r={radius}
          fill="none"
          stroke={darkMode ? '#22262E' : '#EFF1F5'}
          strokeWidth="20"
        />
        {effectiveSegments.map((seg) => {
          const frac = seg.value / effectiveTotal;
          const dash = Math.max(0, frac * circumference - (frac > 0.02 ? 3 : 0));
          const offset = -cumulativeFraction * circumference;
          cumulativeFraction += frac;
          if (seg.value <= 0) return null;
          return (
            <circle
              key={seg.label}
              cx="74"
              cy="74"
              r={radius}
              fill="none"
              stroke={seg.color}
              strokeWidth="20"
              strokeLinecap="butt"
              strokeDasharray={`${dash} ${circumference}`}
              strokeDashoffset={offset}
            />
          );
        })}
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center px-3">
        <span
          className={`text-sm font-bold font-mono tabular-nums leading-tight ${
            darkMode ? 'text-white' : 'text-[#111316]'
          }`}
        >
          {centerValue}
        </span>
        <span className={`text-[10px] mt-0.5 ${darkMode ? 'text-slate-400' : 'text-slate-500'}`}>
          Total Revenue
        </span>
      </div>
    </div>
  );
}

export function AdminDashboardView({
  authUser,
  payments,
  tenants,
  usage,
  onSignInGoogle,
  onRefreshCloud,
  onUpdatePaymentStatus,
  onToggleTenantSuspension,
  onDeductTenantMonthlyBill,
  onRunMonthlyBillingCycle,
  onResetAllData,
  onNavigate,
}: AdminDashboardViewProps) {
  const [adminUnlockedLocal, setAdminUnlockedLocal] = useState(false);
  const [emailInput, setEmailInput] = useState('');
  const [passwordInput, setPasswordInput] = useState('');
  const [verifyingAdmin, setVerifyingAdmin] = useState(false);
  const [authError, setAuthError] = useState('');

  // InsightOS-style Admin Console State
  const [activeSection, setActiveSection] = useState<AdminSection>('dashboard');
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [darkMode, setDarkMode] = useState(false);
  const [period, setPeriod] = useState<AdminPeriodFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [tableTab, setTableTab] = useState<'merchants' | 'payments'>('merchants');
  const [statusFilter, setStatusFilter] = useState<'all' | PaymentStatus>('all');
  const [refreshing, setRefreshing] = useState(false);
  const [confirmResetOpen, setConfirmResetOpen] = useState(false);

  // Billora AI Orb Assistant state
  const [aiInput, setAiInput] = useState('');
  const [aiResponse, setAiResponse] = useState<string | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  const isVerifiedAdmin =
    (authUser?.email?.toLowerCase() === ADMIN_EMAIL && authUser?.emailVerified) ||
    adminUnlockedLocal;

  // Keyboard shortcut Cmd/Ctrl + K to focus Admin search
  useEffect(() => {
    if (!isVerifiedAdmin) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        searchInputRef.current?.focus();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isVerifiedAdmin]);

  const analytics = useMemo(
    () => computeAdminAnalytics(payments, tenants, period),
    [payments, tenants, period]
  );

  const filteredPayments = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return payments.filter((p) => {
      if (statusFilter !== 'all' && p.status !== statusFilter) return false;
      if (!q) return true;
      return (
        p.businessName.toLowerCase().includes(q) ||
        p.customerEmail.toLowerCase().includes(q) ||
        p.utrNumber.toLowerCase().includes(q) ||
        p.payerUpiId.toLowerCase().includes(q) ||
        p.planId.toLowerCase().includes(q)
      );
    });
  }, [payments, statusFilter, searchQuery]);

  const filteredTenantRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return analytics.tenantRows;
    return analytics.tenantRows.filter(
      ({ tenant }) =>
        tenant.businessName.toLowerCase().includes(q) ||
        tenant.email.toLowerCase().includes(q) ||
        tenant.gstin.toLowerCase().includes(q) ||
        tenant.stateCode.toLowerCase().includes(q) ||
        tenant.activePlan.toLowerCase().includes(q)
    );
  }, [analytics.tenantRows, searchQuery]);

  const handleAdminGoogleSignIn = async () => {
    setAuthError('');
    try {
      await onSignInGoogle();
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Google Sign-In failed. Please try again.');
    }
  };

  const handleLocalAdminCheck = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError('');
    setVerifyingAdmin(true);
    try {
      const res = await fetch('/api/admin/verify-login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: emailInput.trim(),
          password: passwordInput,
        }),
      });
      const data = (await res.json()) as { verified?: boolean; error?: string };
      if (!res.ok || !data.verified) {
        setAuthError(
          data.error ||
            'Access denied. Verify both the authorized administrator email and admin password.'
        );
        return;
      }
      setAdminUnlockedLocal(true);
      setPasswordInput('');
    } catch {
      setAuthError('Unable to reach Billora admin verification service. Please retry.');
    } finally {
      setVerifyingAdmin(false);
    }
  };

  const handleRunAiPrompt = (promptText: string) => {
    const answer = answerAdminQuery(promptText, payments, tenants, usage);
    setAiResponse(answer);
    setAiInput('');
  };

  const handleDownloadAdminCsv = () => {
    const csv = buildAdminCsvReport(payments, tenants);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `billora-admin-report-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    setAiResponse(
      `Exported executive CSV report with ${payments.length} UPI settlement(s) and ${tenants.length} monitored shop(s).`
    );
  };

  const handleSyncCloudClick = async () => {
    setRefreshing(true);
    try {
      await onRefreshCloud();
    } finally {
      setRefreshing(false);
    }
  };

  // --------------------------------------------------------------------------
  // RESTRICTED ADMIN LOGIN GATE (Obsidian + Electric Acid Lime Aesthetic)
  // --------------------------------------------------------------------------
  if (!isVerifiedAdmin) {
    return (
      <div className="min-h-screen bg-[#0D0F12] text-white flex items-center justify-center p-6 relative overflow-hidden">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0"
          style={{
            background:
              'radial-gradient(ellipse 60% 45% at 50% 100%, rgba(190, 255, 45, 0.22), transparent 70%)',
          }}
        />
        <div className="relative z-10 max-w-md w-full bg-[#14171C] border border-white/10 rounded-3xl p-7 space-y-5 shadow-2xl">
          <div className="flex items-center gap-3">
            <span className="w-10 h-10 rounded-full bg-[#C6FF2E] text-[#0D0F12] flex items-center justify-center font-extrabold text-sm">
              B
            </span>
            <div>
              <h1 className="text-lg font-bold tracking-tight text-white">Billora Admin OS</h1>
              <p className="text-xs text-slate-400">Restricted Monitoring &amp; UPI Autopay Desk</p>
            </div>
          </div>

          <div className="p-3.5 bg-white/[0.04] border border-white/10 rounded-2xl text-xs text-slate-300 flex items-start gap-2.5">
            <Lock className="w-4 h-4 text-[#C6FF2E] shrink-0 mt-0.5" />
            <span>
              Private control console for live Firestore tenants and{' '}
              <span className="font-mono text-[#D9FF70]">{MERCHANT_UPI_ID}</span> settlements.
            </span>
          </div>

          {authUser && !isVerifiedAdmin && (
            <div className="p-3 text-xs text-amber-100 bg-amber-500/15 border border-amber-500/30 rounded-xl flex items-start gap-2">
              <ShieldAlert className="w-4 h-4 shrink-0 text-amber-300 mt-0.5" />
              <span>
                Signed in with Google as <span className="font-semibold">{authUser.email}</span>
                {authUser.email?.toLowerCase() === ADMIN_EMAIL && !authUser.emailVerified
                  ? ', but this Google email is not verified yet.'
                  : ', which is not the authorized administrator account. Choose the admin Google account below.'}
              </span>
            </div>
          )}

          {authError && (
            <div className="p-3 text-xs text-red-200 bg-red-500/15 border border-red-500/30 rounded-xl flex items-center gap-2">
              <ShieldAlert className="w-4 h-4 shrink-0 text-red-400" />
              <span>{authError}</span>
            </div>
          )}

          <button
            type="button"
            onClick={() => void handleAdminGoogleSignIn()}
            className="w-full py-2.5 px-4 bg-[#C6FF2E] hover:bg-[#B5F018] text-[#0D0F12] text-sm font-bold rounded-xl transition-colors"
          >
            {authUser && !isVerifiedAdmin ? 'Switch Google Account' : 'Sign In with Google (Admin RBAC)'}
          </button>

          <form
            onSubmit={(e) => void handleLocalAdminCheck(e)}
            className="pt-4 border-t border-white/10 space-y-3"
          >
            <div>
              <label
                htmlFor="admin-verify-email"
                className="block text-xs font-medium text-slate-300 mb-1"
              >
                Administrator Email
              </label>
              <input
                id="admin-verify-email"
                type="email"
                required
                value={emailInput}
                onChange={(e) => setEmailInput(e.target.value)}
                placeholder="Authorized admin email"
                className="w-full px-3.5 py-2.5 text-sm bg-[#0D0F12] text-white border border-white/15 rounded-xl focus:outline-none focus:border-[#C6FF2E]"
              />
            </div>
            <div>
              <label
                htmlFor="admin-verify-password"
                className="block text-xs font-medium text-slate-300 mb-1"
              >
                Administrator Password
              </label>
              <input
                id="admin-verify-password"
                type="password"
                required
                value={passwordInput}
                onChange={(e) => setPasswordInput(e.target.value)}
                placeholder="Enter admin password"
                className="w-full px-3.5 py-2.5 text-sm bg-[#0D0F12] text-white border border-white/15 rounded-xl focus:outline-none focus:border-[#C6FF2E]"
              />
            </div>
            <button
              type="submit"
              disabled={verifyingAdmin}
              className="w-full py-2.5 px-4 bg-white/10 hover:bg-white/15 border border-white/15 text-white text-xs font-semibold rounded-xl disabled:opacity-60 transition-colors"
            >
              {verifyingAdmin ? 'Verifying Credentials...' : 'Verify & Open Admin Console'}
            </button>
          </form>

          <div className="text-center">
            <button
              type="button"
              onClick={() => onNavigate('dashboard')}
              className="text-xs text-slate-400 hover:text-[#C6FF2E] transition-colors"
            >
              Return to Billora App
            </button>
          </div>
        </div>
      </div>
    );
  }

  // --------------------------------------------------------------------------
  // INSIGHTOS-INSPIRED ADMIN DASHBOARD CONSOLE
  // --------------------------------------------------------------------------
  const mainNavItems: {
    id: AdminSection;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    badge?: number;
  }[] = [
    { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { id: 'analytics', label: 'Analytics', icon: BarChart3 },
    { id: 'performance', label: 'Sales Performance', icon: TrendingUp },
    {
      id: 'mandates',
      label: 'UPI Mandates',
      icon: CreditCard,
      badge: analytics.pendingCount > 0 ? analytics.pendingCount : undefined,
    },
    { id: 'merchants', label: 'Merchants', icon: Users },
    { id: 'reports', label: 'Reports', icon: FileBarChart2 },
  ];

  const handleSelectNav = (id: AdminSection) => {
    setActiveSection(id);
    setMobileNavOpen(false);
    if (id === 'mandates') setTableTab('payments');
    if (id === 'merchants') setTableTab('merchants');
  };

  // Deal / Mandate Analysis 3-bar heights (clamped for visual balance matching reference)
  const verifiedBarPct = Math.max(
    42,
    Math.min(
      88,
      analytics.activeMandates > 0
        ? Math.round(
            (analytics.activeMandates /
              Math.max(1, analytics.activeMandates + analytics.pendingCount + analytics.overdueCount)) *
              88
          )
        : 68
    )
  );
  const pendingBarPct = Math.max(
    28,
    Math.min(
      62,
      analytics.pendingCount + analytics.overdueCount > 0
        ? 44
        : 32
    )
  );
  const autoDebitBarPct = Math.max(
    36,
    Math.min(
      76,
      analytics.autoDebitEnabledCount > 0
        ? Math.round((analytics.autoDebitEnabledCount / Math.max(1, tenants.length)) * 74)
        : 54
    )
  );

  const shellBg = darkMode ? 'bg-[#0A0C0F] text-white' : 'bg-[#F5F6F8] text-[#111316]';
  const sidebarBg = darkMode
    ? 'bg-[#111318] border-white/10 text-slate-300'
    : 'bg-white border-[#ECEEF2] text-[#4B5563]';
  const cardBg = darkMode
    ? 'bg-[#13161C] border-white/10 text-white'
    : 'bg-white border-[#ECEEF2] text-[#111316]';
  const mutedText = darkMode ? 'text-slate-400' : 'text-[#6B7280]';

  const adminName = authUser?.displayName || 'Jaimin Shukla';
  const adminEmailDisplay = authUser?.email || ADMIN_EMAIL;

  return (
    <div className={`min-h-screen flex ${shellBg}`} data-testid="admin-insightos-shell">
      {/* Mobile Drawer Overlay */}
      {mobileNavOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/45 lg:hidden"
          onClick={() => setMobileNavOpen(false)}
        />
      )}

      {/* Left Sidebar (InsightOS Clean White Rail with Obsidian Lime-Glow Active Item) */}
      <aside
        className={`fixed lg:sticky top-0 left-0 z-40 h-screen w-[232px] border-r flex flex-col shrink-0 transition-transform duration-200 ${sidebarBg} ${
          mobileNavOpen ? 'translate-x-0 shadow-2xl' : '-translate-x-full lg:translate-x-0'
        }`}
      >
        {/* Brand Row */}
        <div className="px-5 py-5 flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => handleSelectNav('dashboard')}
            className="flex items-center gap-2.5 text-left"
          >
            <span className="w-8 h-8 rounded-full bg-[#111316] text-[#C6FF2E] flex items-center justify-center font-extrabold text-xs shrink-0 shadow-xs">
              B
            </span>
            <span
              className={`text-[15px] font-bold tracking-tight ${
                darkMode ? 'text-white' : 'text-[#111316]'
              }`}
            >
              BilloraOS
            </span>
          </button>
          <button
            type="button"
            onClick={() => setMobileNavOpen(false)}
            aria-label="Close admin menu"
            className="p-1.5 rounded-lg lg:hidden hover:bg-slate-100"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Main Nav Group */}
        <nav aria-label="Admin console navigation" className="flex-1 overflow-y-auto px-3.5 space-y-5">
          <div>
            <p className="px-3 pb-2 text-[11px] font-medium text-[#9CA3AF]">Main</p>
            <div className="space-y-1">
              {mainNavItems.map(({ id, label, icon: Icon, badge }) => {
                const active = activeSection === id;
                return (
                  <button
                    key={id}
                    type="button"
                    data-testid={`admin-nav-${id}`}
                    onClick={() => handleSelectNav(id)}
                    className={`w-full relative overflow-hidden flex items-center justify-between gap-2.5 px-3.5 py-2.5 rounded-2xl text-[13px] transition-all duration-150 ${
                      active
                        ? 'bg-[#111316] text-white font-semibold shadow-[0_8px_20px_-6px_rgba(17,19,22,0.5)]'
                        : darkMode
                          ? 'text-slate-400 hover:bg-white/5 hover:text-white font-medium'
                          : 'text-[#6B7280] hover:bg-[#F4F5F7] hover:text-[#111316] font-medium'
                    }`}
                  >
                    {active && (
                      <span
                        aria-hidden="true"
                        className="pointer-events-none absolute inset-x-2 -bottom-2.5 h-5 rounded-full blur-md"
                        style={{ background: 'rgba(198, 255, 46, 0.52)' }}
                      />
                    )}
                    <span className="relative z-10 flex items-center gap-2.5 min-w-0">
                      <Icon
                        className={`w-4 h-4 shrink-0 ${
                          active ? 'text-[#C6FF2E]' : 'text-[#9CA3AF]'
                        }`}
                      />
                      <span className="truncate">{label}</span>
                    </span>
                    {badge !== undefined && (
                      <span className="relative z-10 px-1.5 py-0.5 text-[10px] font-bold rounded-full bg-[#C6FF2E] text-[#111316] tabular-nums">
                        {badge}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Other Section */}
          <div>
            <p className="px-3 pb-2 text-[11px] font-medium text-[#9CA3AF]">Other</p>
            <div className="space-y-1">
              <button
                type="button"
                data-testid="admin-nav-settings"
                onClick={() => handleSelectNav('settings')}
                className={`w-full flex items-center gap-2.5 px-3.5 py-2.5 rounded-2xl text-[13px] transition-colors ${
                  activeSection === 'settings'
                    ? 'bg-[#111316] text-white font-semibold'
                    : darkMode
                      ? 'text-slate-400 hover:bg-white/5 hover:text-white font-medium'
                      : 'text-[#6B7280] hover:bg-[#F4F5F7] hover:text-[#111316] font-medium'
                }`}
              >
                <Settings className="w-4 h-4 shrink-0" />
                <span>Settings</span>
              </button>
              <button
                type="button"
                onClick={() => onNavigate('dashboard')}
                className={`w-full flex items-center gap-2.5 px-3.5 py-2.5 rounded-2xl text-[13px] font-medium transition-colors ${
                  darkMode
                    ? 'text-slate-400 hover:bg-white/5 hover:text-white'
                    : 'text-[#6B7280] hover:bg-[#F4F5F7] hover:text-[#111316]'
                }`}
              >
                <HelpCircle className="w-4 h-4 shrink-0" />
                <span>Exit to App</span>
              </button>
            </div>
          </div>
        </nav>

        {/* Bottom Log out */}
        <div className="p-4 border-t border-[#ECEEF2]/60">
          <button
            type="button"
            onClick={() => {
              setAdminUnlockedLocal(false);
              onNavigate('dashboard');
            }}
            className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-[13px] font-medium transition-colors ${
              darkMode
                ? 'text-slate-400 hover:text-white hover:bg-white/5'
                : 'text-[#6B7280] hover:text-[#111316] hover:bg-[#F4F5F7]'
            }`}
          >
            <LogOut className="w-4 h-4 shrink-0" />
            <span>Log out</span>
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Utility Header Bar */}
        <header className="px-5 sm:px-7 pt-5 pb-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 flex-1 min-w-[220px] max-w-md">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              aria-label="Open admin menu"
              className={`p-2 rounded-xl border lg:hidden ${
                darkMode ? 'border-white/15 bg-[#13161C]' : 'border-[#E5E7EB] bg-white'
              }`}
            >
              <Menu className="w-4 h-4" />
            </button>

            <div
              className={`flex-1 flex items-center gap-2 px-3.5 py-2 rounded-2xl border ${
                darkMode
                  ? 'bg-[#13161C] border-white/10 text-white'
                  : 'bg-white border-[#ECEEF2] text-[#111316] shadow-[0_1px_2px_rgba(0,0,0,0.02)]'
              }`}
            >
              <Search className="w-4 h-4 text-[#9CA3AF] shrink-0" />
              <input
                ref={searchInputRef}
                type="search"
                aria-label="Search merchants, UTR, or plans"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search"
                className="flex-1 bg-transparent text-xs sm:text-sm focus:outline-none min-w-0"
              />
              <span className="hidden sm:inline-flex items-center px-2 py-0.5 rounded-lg bg-[#EAFF9A] text-[#111316] text-[10px] font-semibold whitespace-nowrap">
                ⌘ + K
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            {/* Theme Toggle Pill (Moon + Bright Lime Sun) */}
            <div
              className={`inline-flex items-center p-1 rounded-full border ${
                darkMode ? 'bg-[#13161C] border-white/10' : 'bg-white border-[#ECEEF2]'
              }`}
            >
              <button
                type="button"
                aria-label="Dark admin theme"
                onClick={() => setDarkMode(true)}
                className={`w-7 h-7 rounded-full flex items-center justify-center transition-colors ${
                  darkMode ? 'bg-[#C6FF2E] text-[#111316]' : 'text-[#6B7280] hover:text-[#111316]'
                }`}
              >
                <Moon className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                aria-label="Light admin theme"
                onClick={() => setDarkMode(false)}
                className={`w-7 h-7 rounded-full flex items-center justify-center transition-colors ${
                  !darkMode ? 'bg-[#C6FF2E] text-[#111316]' : 'text-slate-400 hover:text-white'
                }`}
              >
                <Sun className="w-3.5 h-3.5" />
              </button>
            </div>

            {/* Cloud Sync Trigger */}
            <button
              type="button"
              onClick={() => void handleSyncCloudClick()}
              aria-label="Sync live Firestore cloud data"
              title="Sync Live Firestore Cloud Data"
              className={`w-9 h-9 rounded-full border flex items-center justify-center transition-colors ${
                darkMode
                  ? 'bg-[#13161C] border-white/10 text-slate-300 hover:text-[#C6FF2E]'
                  : 'bg-white border-[#ECEEF2] text-[#374151] hover:bg-[#F5F6F8]'
              }`}
            >
              <RefreshCw className={`w-4 h-4 ${refreshing ? 'animate-spin' : ''}`} />
            </button>

            {/* Admin Profile Chip */}
            <div
              className={`inline-flex items-center gap-2.5 pl-1.5 pr-3 py-1 rounded-full border ${
                darkMode ? 'bg-[#13161C] border-white/10' : 'bg-white border-[#ECEEF2]'
              }`}
            >
              <span className="w-7 h-7 rounded-full bg-[#111316] text-[#C6FF2E] text-xs font-bold flex items-center justify-center shrink-0">
                JS
              </span>
              <div className="hidden sm:block text-left leading-tight">
                <p className="text-xs font-semibold truncate max-w-[120px]">{adminName}</p>
                <p className="text-[10px] text-[#9CA3AF] truncate max-w-[130px]">
                  {adminEmailDisplay}
                </p>
              </div>
            </div>
          </div>
        </header>

        <main className="flex-1 px-5 sm:px-7 pb-8 max-w-[1440px] w-full mx-auto space-y-5">
          {/* Page Title & Date Toolbar Row */}
          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <div>
              <h1 className="text-2xl sm:text-[28px] font-bold tracking-tight leading-tight">
                {SECTION_TITLES[activeSection]}
              </h1>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-medium ${
                  darkMode
                    ? 'bg-[#13161C] border-white/10 text-slate-200'
                    : 'bg-white border-[#ECEEF2] text-[#374151]'
                }`}
              >
                <Calendar className="w-3.5 h-3.5 text-[#6B7280]" />
                <select
                  aria-label="Select date range"
                  value={period}
                  onChange={(e) => setPeriod(e.target.value as AdminPeriodFilter)}
                  className="bg-transparent focus:outline-none text-xs font-medium cursor-pointer"
                >
                  {(Object.keys(PERIOD_LABELS) as AdminPeriodFilter[]).map((key) => (
                    <option key={key} value={key} className="text-slate-900">
                      {PERIOD_LABELS[key]}
                    </option>
                  ))}
                </select>
              </div>

              <button
                type="button"
                onClick={handleDownloadAdminCsv}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-semibold transition-colors whitespace-nowrap ${
                  darkMode
                    ? 'bg-[#13161C] border-white/10 text-white hover:border-[#C6FF2E]/50'
                    : 'bg-white border-[#ECEEF2] text-[#111316] hover:bg-[#F5F6F8]'
                }`}
              >
                <Download className="w-3.5 h-3.5" />
                Export CSV
              </button>

              <button
                type="button"
                onClick={onRunMonthlyBillingCycle}
                data-testid="run-monthly-billing-btn"
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-[#111316] hover:bg-[#232730] text-[#C6FF2E] text-xs font-semibold transition-colors whitespace-nowrap"
              >
                <PlayCircle className="w-3.5 h-3.5" />
                Run Due Monthly Deductions
              </button>
            </div>
          </div>

          {/* SETTINGS VIEW (Reset All Data + Cloud Info) */}
          {activeSection === 'settings' && (
            <section className={`rounded-3xl border p-6 space-y-5 ${cardBg}`}>
              <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200/60 pb-4">
                <div>
                  <h2 className="text-base font-bold">Platform Configuration &amp; Data Reset</h2>
                  <p className={`text-xs mt-0.5 ${mutedText}`}>
                    Merchant UPI Settlement ID:{' '}
                    <span className="font-mono font-semibold">{MERCHANT_UPI_ID}</span> · Admin:{' '}
                    <span className="font-mono">{adminEmailDisplay}</span>
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void handleSyncCloudClick()}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#C6FF2E] text-[#111316] text-xs font-bold hover:bg-[#B5F018]"
                >
                  <Cloud className="w-3.5 h-3.5" />
                  Sync Live Firestore
                </button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="p-4 rounded-2xl border border-slate-200/70 space-y-2">
                  <div className="flex items-center gap-2 text-sm font-semibold">
                    <Smartphone className="w-4 h-4 text-[#5B4CFF]" />
                    <span>Multi-Device Cloud Sync Status</span>
                  </div>
                  <p className={`text-xs ${mutedText}`}>
                    {authUser
                      ? `Connected as ${authUser.email}. New merchant payments and app suspensions sync live across all connected devices.`
                      : 'Sign in with your authorized Google account to stream live Firestore updates across phones & desktop.'}
                  </p>
                  {!authUser && (
                    <button
                      type="button"
                      onClick={() => void handleAdminGoogleSignIn()}
                      className="mt-1 px-3 py-1.5 bg-[#111316] text-white text-xs font-semibold rounded-xl"
                    >
                      Connect Admin Google Account
                    </button>
                  )}
                </div>

                <div className="p-4 rounded-2xl border border-red-200 bg-red-50/40 text-slate-900 space-y-2.5">
                  <div className="flex items-center gap-2 text-sm font-semibold text-red-700">
                    <Trash2 className="w-4 h-4" />
                    <span>Danger Zone: Reset Local Workspace Data</span>
                  </div>
                  <p className="text-xs text-slate-600">
                    Clears all locally stored invoices, items, parties, and settlements to a fresh empty Billora state.
                  </p>
                  {!confirmResetOpen ? (
                    <button
                      type="button"
                      data-testid="admin-reset-data-btn"
                      onClick={() => setConfirmResetOpen(true)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-red-600 hover:bg-red-700 text-white text-xs font-semibold rounded-xl"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      Reset All Data
                    </button>
                  ) : (
                    <div className="inline-flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        data-testid="admin-confirm-reset-btn"
                        onClick={() => {
                          onResetAllData();
                          setConfirmResetOpen(false);
                        }}
                        className="px-3 py-1.5 bg-red-600 hover:bg-red-700 text-white text-xs font-bold rounded-xl"
                      >
                        Confirm Reset All Data
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmResetOpen(false)}
                        className="px-3 py-1.5 bg-white border border-slate-200 text-slate-700 text-xs font-medium rounded-xl"
                      >
                        Cancel
                      </button>
                    </div>
                  )}
                </div>
              </div>
            </section>
          )}

          {/* MAIN INSIGHTOS ASYMMETRIC BENTO GRID (8 cols left + 4 cols right) */}
          {activeSection !== 'settings' && (
            <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-stretch">
              {/* LEFT 8 COLUMNS: Dark Obsidian Hero + (Sales Analysis Donut + Pastel Lime Mandate Analysis) */}
              <div className="xl:col-span-8 flex flex-col gap-5">
                {/* 1. Smart Revenue Distribution — Dark Obsidian Card with Electric Acid Lime Glow */}
                <section
                  className="relative overflow-hidden rounded-[26px] bg-[#0D0F12] text-white p-5 sm:p-6 shadow-[0_14px_34px_-18px_rgba(13,15,18,0.65)]"
                  data-testid="admin-smart-distribution-card"
                >
                  {/* Signature subtle lime bottom ambient glow */}
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-x-0 -bottom-12 h-36 opacity-80"
                    style={{
                      background:
                        'radial-gradient(ellipse 75% 70% at 50% 100%, rgba(188, 255, 42, 0.32), transparent 72%)',
                    }}
                  />

                  <div className="relative z-10 space-y-4">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <h2 className="text-lg sm:text-[19px] font-semibold tracking-tight text-white">
                          Smart Revenue Distribution
                        </h2>
                        <p className="text-xs text-slate-400 mt-0.5">
                          Live UPI Autopay settlements ({MERCHANT_UPI_ID}), mandate conversion, and shop activity.
                        </p>
                      </div>
                      <span className="text-[11px] font-mono text-[#D2FF66]">
                        MRR {formatINR(analytics.monthlyRecurringRunRate, false)}/mo
                      </span>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                      {/* KPI 1: Total Income */}
                      <div className="relative overflow-hidden rounded-2xl bg-[#16191F]/90 border border-white/10 p-4">
                        <div
                          aria-hidden="true"
                          className="pointer-events-none absolute inset-x-0 bottom-0 h-14"
                          style={{
                            background:
                              'radial-gradient(ellipse 80% 75% at 50% 110%, rgba(182, 255, 40, 0.28), transparent 75%)',
                          }}
                        />
                        <div className="relative z-10">
                          <div className="flex items-center gap-2 text-xs text-slate-300">
                            <span className="w-6 h-6 rounded-lg bg-white/10 flex items-center justify-center text-[#C6FF2E]">
                              <CreditCard className="w-3.5 h-3.5" />
                            </span>
                            <span>Total Income</span>
                          </div>
                          <p className="text-2xl font-bold font-mono tabular-nums text-white mt-3 tracking-tight">
                            {formatINR(analytics.verifiedRevenue, false)}
                          </p>
                          <p className="text-[11px] text-slate-400 mt-1">
                            {formatINR(analytics.pendingRevenue, false)} pending UTR check
                          </p>
                        </div>
                      </div>

                      {/* KPI 2: Conversion / ROI */}
                      <div className="relative overflow-hidden rounded-2xl bg-[#16191F]/90 border border-white/10 p-4">
                        <div
                          aria-hidden="true"
                          className="pointer-events-none absolute inset-x-0 bottom-0 h-14"
                          style={{
                            background:
                              'radial-gradient(ellipse 80% 75% at 50% 110%, rgba(182, 255, 40, 0.24), transparent 75%)',
                          }}
                        />
                        <div className="relative z-10">
                          <div className="flex items-center gap-2 text-xs text-slate-300">
                            <span className="w-6 h-6 rounded-lg bg-white/10 flex items-center justify-center text-[#C6FF2E]">
                              <TrendingUp className="w-3.5 h-3.5" />
                            </span>
                            <span>Verified Rate</span>
                          </div>
                          <p className="text-2xl font-bold font-mono tabular-nums text-white mt-3 tracking-tight">
                            +{analytics.collectionRatePct}
                            <span className="text-sm font-medium text-slate-400 ml-0.5">%</span>
                          </p>
                          <p className="text-[11px] text-slate-400 mt-1">
                            {analytics.activeMandates} verified · {analytics.pendingCount} pending
                          </p>
                        </div>
                      </div>

                      {/* KPI 3: Monitored Businesses */}
                      <div className="relative overflow-hidden rounded-2xl bg-[#16191F]/90 border border-white/10 p-4">
                        <div
                          aria-hidden="true"
                          className="pointer-events-none absolute inset-x-0 bottom-0 h-14"
                          style={{
                            background:
                              'radial-gradient(ellipse 80% 75% at 50% 110%, rgba(182, 255, 40, 0.26), transparent 75%)',
                          }}
                        />
                        <div className="relative z-10">
                          <div className="flex items-center gap-2 text-xs text-slate-300">
                            <span className="w-6 h-6 rounded-lg bg-white/10 flex items-center justify-center text-[#C6FF2E]">
                              <Users className="w-3.5 h-3.5" />
                            </span>
                            <span>Active Businesses</span>
                          </div>
                          <p className="text-2xl font-bold font-mono tabular-nums text-white mt-3 tracking-tight">
                            {tenants.length}
                          </p>
                          <p className="text-[11px] text-slate-400 mt-1">
                            {analytics.overdueCount} due · {analytics.suspendedCount} stopped
                          </p>
                        </div>
                      </div>
                    </div>
                  </div>
                </section>

                {/* 2. Middle 2-Card Row: Sales Analysis (Donut) + Mandate Analysis (Electric Pastel Lime) */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-5 flex-1">
                  {/* Left: White Sales Analysis Donut Card */}
                  <section
                    className={`rounded-[26px] border p-5 flex flex-col justify-between gap-4 ${cardBg}`}
                    data-testid="admin-sales-analysis-card"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="w-6 h-6 rounded-lg bg-[#EAFF9A] text-[#111316] flex items-center justify-center">
                          <PieChart className="w-3.5 h-3.5" />
                        </span>
                        <h3 className="text-sm font-bold">Sales Analysis</h3>
                      </div>
                      <span
                        className={`text-[11px] font-medium px-2.5 py-1 rounded-full ${
                          darkMode ? 'bg-white/5 text-slate-300' : 'bg-[#F5F6F8] text-[#4B5563]'
                        }`}
                      >
                        {PERIOD_LABELS[period]}
                      </span>
                    </div>

                    <div className="flex items-center justify-between gap-4 py-1">
                      <SalesDonutChart
                        segments={analytics.donutSegments}
                        centerValue={formatINR(analytics.totalTrackedRevenue, false)}
                        darkMode={darkMode}
                      />

                      <div className="flex-1 space-y-3 min-w-0">
                        {analytics.donutSegments.map((seg) => (
                          <div key={seg.label} className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2 min-w-0">
                              <span
                                className="w-2.5 h-2.5 rounded-full shrink-0"
                                style={{ backgroundColor: seg.color }}
                              />
                              <span className="text-sm font-bold font-mono tabular-nums">
                                {seg.count}
                              </span>
                            </div>
                            <span className={`text-xs truncate ${mutedText}`}>{seg.label}</span>
                          </div>
                        ))}
                      </div>
                    </div>

                    <p className={`text-[11px] pt-2 border-t ${darkMode ? 'border-white/10' : 'border-[#F1F2F6]'} ${mutedText}`}>
                      Calculated from aggregated UPI settlements and workspace activity ({usage.invoicesCreated} bills).
                    </p>
                  </section>

                  {/* Right: Electric Pastel Lime Mandate Analysis Card (Exact signature look from screenshot!) */}
                  <section
                    className="rounded-[26px] bg-[#E8FF96] text-[#111316] p-5 flex flex-col justify-between gap-4 border border-[#DAF57C]"
                    data-testid="admin-mandate-analysis-card"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="w-6 h-6 rounded-lg bg-[#111316] text-[#C6FF2E] flex items-center justify-center">
                          <BarChart3 className="w-3.5 h-3.5" />
                        </span>
                        <h3 className="text-sm font-bold text-[#111316]">Mandate Analysis</h3>
                      </div>
                      <span className="text-[11px] font-semibold px-2.5 py-1 rounded-full bg-white/80 text-[#111316]">
                        {PERIOD_LABELS[period]}
                      </span>
                    </div>

                    {/* 3-Column Signature Chart matching "Deal Analysis" in reference */}
                    <div className="grid grid-cols-3 gap-2.5 items-end h-[168px] pt-2">
                      {/* Col 1: Diagonal Striped Lime Bar */}
                      <div className="flex flex-col justify-end h-full gap-1.5">
                        <div className="bg-white rounded-xl px-2 py-1 text-[10px] font-semibold text-[#111316] shadow-xs flex items-center justify-between gap-1">
                          <span className="truncate">Verified</span>
                          <span className="font-mono font-bold tabular-nums">
                            {analytics.activeMandates}
                          </span>
                        </div>
                        <div
                          className="w-full rounded-2xl border border-[#B2EC1D]/70 transition-all"
                          style={{
                            height: `${verifiedBarPct}%`,
                            backgroundImage:
                              'repeating-linear-gradient(-45deg, #B5F31E 0px, #B5F31E 5px, #D6FA68 5px, #D6FA68 10px)',
                          }}
                        />
                      </div>

                      {/* Col 2: Obsidian Black Block */}
                      <div className="flex flex-col justify-end h-full gap-1.5">
                        <div className="bg-white rounded-xl px-2 py-1 text-[10px] font-semibold text-[#111316] shadow-xs flex items-center justify-between gap-1">
                          <span className="truncate">Pending</span>
                          <span className="font-mono font-bold tabular-nums">
                            {analytics.pendingCount + analytics.overdueCount}
                          </span>
                        </div>
                        <div
                          className="w-full rounded-2xl bg-[#111316] shadow-md transition-all"
                          style={{ height: `${pendingBarPct}%` }}
                        />
                      </div>

                      {/* Col 3: Soft Translucent White Bar */}
                      <div className="flex flex-col justify-end h-full gap-1.5">
                        <div className="bg-white rounded-xl px-2 py-1 text-[10px] font-semibold text-[#111316] shadow-xs flex items-center justify-between gap-1">
                          <span className="truncate">Auto-Debit</span>
                          <span className="font-mono font-bold tabular-nums">
                            {analytics.autoDebitEnabledCount}
                          </span>
                        </div>
                        <div
                          className="w-full rounded-2xl bg-white/60 border border-white/80 transition-all"
                          style={{ height: `${autoDebitBarPct}%` }}
                        />
                      </div>
                    </div>
                  </section>
                </div>
              </div>

              {/* RIGHT 4 COLUMNS: Dark Obsidian Luminous Orb Assistant Card ("Billora AI") */}
              <section
                className="xl:col-span-4 rounded-[26px] bg-[#0D0F12] text-white p-5 flex flex-col justify-between gap-4 relative overflow-hidden shadow-[0_14px_34px_-18px_rgba(13,15,18,0.65)]"
                data-testid="admin-orb-assistant-card"
              >
                {/* Ambient orb halo */}
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute top-14 left-1/2 -translate-x-1/2 w-56 h-56 rounded-full blur-3xl opacity-35"
                  style={{
                    background:
                      'radial-gradient(circle, rgba(186,255,41,0.8) 0%, rgba(20,184,166,0.45) 55%, transparent 75%)',
                  }}
                />

                {/* Top Card Header (- | Billora AI | +) */}
                <div className="relative z-10 flex items-center justify-between">
                  <button
                    type="button"
                    aria-label="Clear assistant answer"
                    onClick={() => setAiResponse(null)}
                    className="w-8 h-8 rounded-full bg-white/[0.07] hover:bg-white/[0.14] border border-white/10 flex items-center justify-center text-slate-300 transition-colors"
                  >
                    <Minus className="w-3.5 h-3.5" />
                  </button>
                  <span className="text-xs font-semibold tracking-wide text-slate-200">
                    Billora AI
                  </span>
                  <button
                    type="button"
                    aria-label="Run quick platform audit"
                    onClick={() => handleRunAiPrompt('pro analysis')}
                    className="w-8 h-8 rounded-full bg-white/[0.07] hover:bg-white/[0.14] border border-white/10 flex items-center justify-center text-slate-300 transition-colors"
                  >
                    <Plus className="w-3.5 h-3.5" />
                  </button>
                </div>

                {/* Luminous Iridescent Lime-Emerald-Cyan Glass Orb */}
                <div className="relative z-10 flex flex-col items-center text-center py-2">
                  <div className="relative w-32 h-32 flex items-center justify-center">
                    <div
                      className="w-28 h-28 rounded-full relative shadow-[0_0_50px_rgba(176,255,46,0.45)]"
                      style={{
                        background:
                          'radial-gradient(circle at 30% 25%, #FFFFFF 0%, #EAFF9C 24%, #6EE7B7 54%, #14B8A6 78%, #0A2E2A 100%)',
                        boxShadow:
                          'inset -10px -14px 26px rgba(10, 30, 26, 0.55), inset 8px 10px 22px rgba(255, 255, 255, 0.72), 0 0 42px rgba(180, 255, 42, 0.35)',
                      }}
                    >
                      <div
                        className="absolute inset-2 rounded-full opacity-75"
                        style={{
                          background:
                            'radial-gradient(circle at 68% 74%, rgba(198,255,46,0.85) 0%, transparent 52%)',
                        }}
                      />
                    </div>
                  </div>

                  <p className="text-sm font-medium text-white mt-3">
                    How can I assist you today?
                  </p>

                  {/* Live Query Answer Box */}
                  {aiResponse && (
                    <div
                      data-testid="admin-ai-answer"
                      className="mt-3 w-full text-left text-xs leading-relaxed text-slate-200 bg-white/[0.06] border border-[#C6FF2E]/30 rounded-2xl p-3"
                    >
                      {aiResponse}
                    </div>
                  )}
                </div>

                {/* 2 Action Tiles: Pro Analysis & Report */}
                <div className="relative z-10 space-y-3">
                  <div className="grid grid-cols-2 gap-3">
                    <button
                      type="button"
                      data-testid="admin-pro-analysis-btn"
                      onClick={() => handleRunAiPrompt('pro analysis')}
                      className="rounded-2xl bg-white/[0.06] hover:bg-white/[0.11] border border-white/10 p-3.5 flex flex-col items-center justify-center gap-2 transition-colors"
                    >
                      <span className="w-8 h-8 rounded-xl bg-white/10 flex items-center justify-center text-[#C6FF2E]">
                        <PieChart className="w-4 h-4" />
                      </span>
                      <span className="text-xs font-medium text-slate-200">Pro Analysis</span>
                    </button>

                    <button
                      type="button"
                      data-testid="admin-export-report-btn"
                      onClick={handleDownloadAdminCsv}
                      className="rounded-2xl bg-white/[0.06] hover:bg-white/[0.11] border border-white/10 p-3.5 flex flex-col items-center justify-center gap-2 transition-colors"
                    >
                      <span className="w-8 h-8 rounded-xl bg-white/10 flex items-center justify-center text-[#C6FF2E]">
                        <FileText className="w-4 h-4" />
                      </span>
                      <span className="text-xs font-medium text-slate-200">Report</span>
                    </button>
                  </div>

                  {/* Ask Anything Input */}
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      handleRunAiPrompt(aiInput || 'pro analysis');
                    }}
                    className="flex items-center gap-2 bg-[#16191F] border border-white/10 rounded-2xl px-3.5 py-2"
                  >
                    <input
                      type="text"
                      aria-label="Ask Billora Admin AI"
                      value={aiInput}
                      onChange={(e) => setAiInput(e.target.value)}
                      placeholder="Ask anything... (pending, overdue, revenue)"
                      className="flex-1 bg-transparent text-xs text-white placeholder:text-slate-500 focus:outline-none min-w-0"
                    />
                    <button
                      type="submit"
                      aria-label="Submit admin question"
                      className="w-7 h-7 rounded-xl bg-[#C6FF2E] hover:bg-[#B4F01A] text-[#0D0F12] flex items-center justify-center shrink-0 transition-colors"
                    >
                      <Send className="w-3.5 h-3.5" />
                    </button>
                  </form>
                </div>
              </section>
            </div>
          )}

          {/* REPORTS / WORKSPACE TELEMETRY BAR */}
          {activeSection === 'reports' && (
            <section className={`rounded-3xl border p-5 flex flex-wrap items-center justify-between gap-4 ${cardBg}`}>
              <div className="flex items-center gap-2.5">
                <BilloraLogo size={26} />
                <div>
                  <h2 className="text-sm font-bold">Live Workspace Usage Telemetry</h2>
                  <p className={`text-xs ${mutedText}`}>
                    Aggregated billing, scanner, and thermal print counts across synced workspaces.
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-5 font-mono text-xs tabular-nums">
                <span>
                  Invoices: <strong>{usage.invoicesCreated}</strong>
                </span>
                <span>
                  Scans: <strong>{usage.barcodesScanned}</strong>
                </span>
                <span>
                  Bills Printed: <strong>{usage.billsPrinted}</strong>
                </span>
                <span>
                  Labels: <strong>{usage.labelsPrinted}</strong>
                </span>
                <span>
                  AI Summaries: <strong>{usage.aiSummariesRun}</strong>
                </span>
              </div>
            </section>
          )}

          {/* BOTTOM FULL-WIDTH WHITE CARD: Top Merchants & UPI Autopay Settlements */}
          {activeSection !== 'settings' && (
            <section
              className={`rounded-[26px] border overflow-hidden ${cardBg}`}
              data-testid="admin-top-opportunities-table"
            >
              {/* Table Header Bar */}
              <div
                className={`px-5 py-4 border-b flex flex-wrap items-center justify-between gap-3 ${
                  darkMode ? 'border-white/10' : 'border-[#F0F1F5]'
                }`}
              >
                <div className="flex flex-wrap items-center gap-3">
                  <div className="flex items-center gap-2">
                    <span className="w-7 h-7 rounded-xl bg-[#EAFF9A] text-[#111316] flex items-center justify-center">
                      <LayoutGrid className="w-4 h-4" />
                    </span>
                    <h2 className="text-base font-bold">
                      {tableTab === 'merchants'
                        ? 'Top Merchants & Auto-Debit Accounts'
                        : 'UPI Autopay Mandates & UTR Queue'}
                    </h2>
                  </div>

                  {/* Interactive Tab Switcher: Merchants vs UPI Mandates */}
                  <div
                    className={`inline-flex items-center p-1 rounded-xl ${
                      darkMode ? 'bg-white/5' : 'bg-[#F4F5F7]'
                    }`}
                  >
                    <button
                      type="button"
                      data-testid="admin-tab-merchants"
                      onClick={() => setTableTab('merchants')}
                      className={`px-3 py-1 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
                        tableTab === 'merchants'
                          ? 'bg-[#111316] text-white'
                          : mutedText
                      }`}
                    >
                      Merchants ({filteredTenantRows.length})
                    </button>
                    <button
                      type="button"
                      data-testid="admin-tab-payments"
                      onClick={() => setTableTab('payments')}
                      className={`px-3 py-1 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
                        tableTab === 'payments'
                          ? 'bg-[#111316] text-white'
                          : mutedText
                      }`}
                    >
                      UPI Mandates ({filteredPayments.length})
                    </button>
                  </div>
                </div>

                {/* Right-side Filters */}
                <div className="flex flex-wrap items-center gap-2">
                  {tableTab === 'payments' && (
                    <div
                      className={`inline-flex items-center gap-1 p-1 rounded-xl ${
                        darkMode ? 'bg-white/5' : 'bg-[#F4F5F7]'
                      }`}
                    >
                      {(['all', 'pending', 'verified', 'revoked', 'refunded'] as const).map(
                        (st) => (
                          <button
                            key={st}
                            type="button"
                            onClick={() => setStatusFilter(st)}
                            className={`px-2.5 py-1 text-[11px] font-semibold rounded-lg capitalize transition-colors ${
                              statusFilter === st
                                ? 'bg-white text-[#111316] shadow-xs'
                                : mutedText
                            }`}
                          >
                            {st}
                          </button>
                        )
                      )}
                    </div>
                  )}

                  <span
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-medium ${
                      darkMode ? 'border-white/10 text-slate-300' : 'border-[#ECEEF2] text-[#4B5563]'
                    }`}
                  >
                    <Filter className="w-3.5 h-3.5" />
                    {PERIOD_LABELS[period]}
                  </span>
                </div>
              </div>

              {/* MERCHANTS TABLE (Matches InsightOS "Top opportunities" table layout with vertical segmented Risk/Health meter!) */}
              {tableTab === 'merchants' ? (
                <div className="overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead>
                      <tr
                        className={`border-b ${
                          darkMode
                            ? 'border-white/10 text-slate-400 bg-white/[0.02]'
                            : 'border-[#F0F1F5] text-[#9CA3AF] bg-[#FAFAFC]'
                        }`}
                      >
                        <th className="py-3 px-5 text-left font-medium">Name</th>
                        <th className="py-3 px-3 text-left font-medium">Plan &amp; State</th>
                        <th className="py-3 px-3 text-left font-medium">Health Score</th>
                        <th className="py-3 px-3 text-left font-medium">Account Status Level</th>
                        <th className="py-3 px-3 text-left font-medium">Next Debit</th>
                        <th className="py-3 px-3 text-right font-medium">Account Value</th>
                        <th className="py-3 px-5 text-right font-medium">Controls</th>
                      </tr>
                    </thead>
                    <tbody
                      className={`divide-y ${darkMode ? 'divide-white/5' : 'divide-[#F2F3F7]'}`}
                    >
                      {filteredTenantRows.length === 0 ? (
                        <tr>
                          <td colSpan={7} className={`py-10 px-5 text-center ${mutedText}`}>
                            No active businesses registered yet. Once a shopkeeper signs up or submits a UPI Autopay plan, their account appears here live.
                          </td>
                        </tr>
                      ) : (
                        filteredTenantRows.map(
                          ({
                            tenant: t,
                            recurringValue,
                            healthScore,
                            riskTone,
                            filledBars,
                            dueNow,
                            statusLabel,
                          }) => {
                            const initials =
                              (t.businessName || 'SH')
                                .split(/\s+/)
                                .slice(0, 2)
                                .map((w) => w[0]?.toUpperCase() || '')
                                .join('') || 'SH';
                            return (
                              <tr
                                key={t.ownerId}
                                className={
                                  t.accessSuspended
                                    ? darkMode
                                      ? 'bg-red-950/20'
                                      : 'bg-red-50/40'
                                    : darkMode
                                      ? 'hover:bg-white/[0.03]'
                                      : 'hover:bg-[#FAFAFC]'
                                }
                              >
                                <td className="py-3.5 px-5">
                                  <div className="flex items-center gap-3">
                                    <span
                                      className={`w-8 h-8 rounded-full flex items-center justify-center text-[11px] font-bold shrink-0 ${
                                        riskTone === 'lime'
                                          ? 'bg-[#111316] text-[#C6FF2E]'
                                          : riskTone === 'indigo'
                                            ? 'bg-[#5B4CFF] text-white'
                                            : 'bg-red-600 text-white'
                                      }`}
                                    >
                                      {initials}
                                    </span>
                                    <div className="min-w-0">
                                      <p className="font-semibold truncate max-w-[180px]">
                                        {t.businessName}
                                      </p>
                                      <p className={`text-[11px] truncate max-w-[180px] ${mutedText}`}>
                                        {t.email || t.gstin || 'No email'}
                                      </p>
                                    </div>
                                  </div>
                                </td>
                                <td className="py-3.5 px-3">
                                  <p className="font-semibold capitalize">
                                    {t.activePlan} · {t.billingCycle}
                                  </p>
                                  <p className={`text-[11px] ${mutedText}`}>
                                    {t.stateCode || 'India'}
                                  </p>
                                </td>
                                <td className="py-3.5 px-3 font-mono font-bold tabular-nums">
                                  {healthScore}%
                                </td>
                                <td className="py-3.5 px-3">
                                  <div className="flex flex-col gap-1">
                                    <SegmentedRiskMeter filled={filledBars} tone={riskTone} />
                                    <span
                                      className={`text-[11px] font-medium ${
                                        riskTone === 'crimson'
                                          ? 'text-red-600'
                                          : riskTone === 'indigo'
                                            ? 'text-[#5B4CFF]'
                                            : 'text-emerald-700'
                                      }`}
                                    >
                                      {statusLabel}
                                    </span>
                                  </div>
                                </td>
                                <td className="py-3.5 px-3 font-mono">
                                  <div className="inline-flex items-center gap-1">
                                    <CalendarClock className="w-3.5 h-3.5 text-[#5B4CFF] shrink-0" />
                                    <span>{t.nextDebitDate || 'Pending'}</span>
                                  </div>
                                  {(t.billingOverdue || dueNow) && !t.accessSuspended && (
                                    <p className="text-[10px] font-sans font-semibold text-amber-600 flex items-center gap-1 mt-0.5">
                                      <AlertTriangle className="w-3 h-3" />
                                      Due Now
                                    </p>
                                  )}
                                </td>
                                <td className="py-3.5 px-3 text-right font-mono font-bold tabular-nums">
                                  +{formatINR(recurringValue, false)}
                                </td>
                                <td className="py-3.5 px-5 text-right whitespace-nowrap">
                                  <div className="inline-flex items-center gap-1.5">
                                    <button
                                      type="button"
                                      onClick={() => onDeductTenantMonthlyBill(t)}
                                      data-testid={`deduct-bill-${t.ownerId}`}
                                      className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-[#EAFF9A] hover:bg-[#D8F966] text-[#111316] rounded-xl font-semibold transition-colors"
                                    >
                                      <ArrowUpRight className="w-3.5 h-3.5" />
                                      Deduct {t.billingCycle === 'monthly' ? 'Mo' : 'Yr'}
                                    </button>
                                    {t.accessSuspended ? (
                                      <button
                                        type="button"
                                        onClick={() => onToggleTenantSuspension(t, false)}
                                        data-testid={`restore-app-${t.ownerId}`}
                                        className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl font-semibold"
                                      >
                                        <CheckCircle2 className="w-3.5 h-3.5" />
                                        Restore
                                      </button>
                                    ) : (
                                      <button
                                        type="button"
                                        onClick={() =>
                                          onToggleTenantSuspension(
                                            t,
                                            true,
                                            `Monthly subscription bill (${formatINR(recurringValue, false)}) is unpaid. Pay via UPI Autopay (${MERCHANT_UPI_ID}) to resume Billora.`
                                          )
                                        }
                                        data-testid={`stop-app-${t.ownerId}`}
                                        className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-[#111316] hover:bg-red-600 text-white rounded-xl font-semibold transition-colors"
                                      >
                                        <Ban className="w-3.5 h-3.5" />
                                        Stop App Usage
                                      </button>
                                    )}
                                  </div>
                                </td>
                              </tr>
                            );
                          }
                        )
                      )}
                    </tbody>
                  </table>
                </div>
              ) : (
                /* UPI AUTOPAY MANDATES & UTR VERIFICATION TABLE */
                <div className="overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead>
                      <tr
                        className={`border-b ${
                          darkMode
                            ? 'border-white/10 text-slate-400 bg-white/[0.02]'
                            : 'border-[#F0F1F5] text-[#9CA3AF] bg-[#FAFAFC]'
                        }`}
                      >
                        <th className="py-3 px-5 text-left font-medium">Business &amp; Email</th>
                        <th className="py-3 px-3 text-left font-medium">Plan / Cycle</th>
                        <th className="py-3 px-3 text-left font-medium">Payer UPI &amp; UTR</th>
                        <th className="py-3 px-3 text-left font-medium">Status</th>
                        <th className="py-3 px-3 text-right font-medium">Amount</th>
                        <th className="py-3 px-5 text-right font-medium">Admin Actions</th>
                      </tr>
                    </thead>
                    <tbody
                      className={`divide-y ${darkMode ? 'divide-white/5' : 'divide-[#F2F3F7]'}`}
                    >
                      {filteredPayments.length === 0 ? (
                        <tr>
                          <td colSpan={6} className={`py-10 px-5 text-center ${mutedText}`}>
                            No UPI Autopay submissions match this filter. New shopkeeper payments sent to{' '}
                            <span className="font-mono">{MERCHANT_UPI_ID}</span> will appear here live.
                          </td>
                        </tr>
                      ) : (
                        filteredPayments.map((pay) => (
                          <tr
                            key={pay.id}
                            className={darkMode ? 'hover:bg-white/[0.03]' : 'hover:bg-[#FAFAFC]'}
                          >
                            <td className="py-3.5 px-5">
                              <p className="font-semibold">{pay.businessName}</p>
                              <p className={`text-[11px] ${mutedText}`}>
                                {pay.customerEmail || '—'}
                              </p>
                            </td>
                            <td className="py-3.5 px-3">
                              <p className="font-semibold">{BOREBILL_PLANS[pay.planId].name}</p>
                              <p className={`font-mono text-[11px] capitalize ${mutedText}`}>
                                {pay.billingCycle} · Next {pay.nextDebitDate}
                              </p>
                            </td>
                            <td className="py-3.5 px-3 font-mono">
                              <p>{pay.payerUpiId}</p>
                              <p className={`text-[11px] ${mutedText}`}>UTR: {pay.utrNumber}</p>
                            </td>
                            <td className="py-3.5 px-3 font-semibold uppercase">
                              <span
                                className={
                                  pay.status === 'verified'
                                    ? 'text-emerald-600'
                                    : pay.status === 'pending'
                                      ? 'text-[#5B4CFF]'
                                      : 'text-red-600'
                                }
                              >
                                {pay.status}
                              </span>
                            </td>
                            <td className="py-3.5 px-3 text-right font-mono font-bold tabular-nums">
                              +{formatINR(pay.amount, false)}
                            </td>
                            <td className="py-3.5 px-5 text-right whitespace-nowrap">
                              <div className="inline-flex items-center gap-1.5">
                                {pay.status !== 'verified' && pay.status !== 'refunded' && (
                                  <button
                                    type="button"
                                    data-testid={`confirm-payment-${pay.id}`}
                                    onClick={() =>
                                      onUpdatePaymentStatus(
                                        pay,
                                        'verified',
                                        'Confirmed by Billora Admin against Junio settlement'
                                      )
                                    }
                                    className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-[#C6FF2E] hover:bg-[#B4F01A] text-[#111316] rounded-xl font-bold"
                                  >
                                    <CheckCircle2 className="w-3.5 h-3.5" />
                                    Confirm Payment
                                  </button>
                                )}
                                {pay.status === 'verified' && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      onUpdatePaymentStatus(
                                        pay,
                                        'revoked',
                                        'Mandate paused by admin'
                                      )
                                    }
                                    className="inline-flex items-center gap-1 px-2.5 py-1.5 border border-amber-300 text-amber-800 bg-amber-50 rounded-xl font-semibold hover:bg-amber-100"
                                  >
                                    <XCircle className="w-3.5 h-3.5" />
                                    Pause
                                  </button>
                                )}
                                {pay.status !== 'refunded' && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      onUpdatePaymentStatus(
                                        pay,
                                        'refunded',
                                        'Refund processed to payer UPI'
                                      )
                                    }
                                    className="inline-flex items-center gap-1 px-2.5 py-1.5 border border-slate-200 text-slate-700 bg-white rounded-xl font-medium hover:bg-slate-100"
                                  >
                                    <RotateCcw className="w-3.5 h-3.5" />
                                    Refund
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
              )}
            </section>
          )}
        </main>
      </div>
    </div>
  );
}

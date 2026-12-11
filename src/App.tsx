import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BarChart3,
  Bell,
  Boxes,
  ChevronRight,
  Cloud,
  CloudOff,
  Crown,
  FilePlus2,
  FileText,
  Headphones,
  Languages,
  Layers,
  LayoutDashboard,
  Menu,
  Palette,
  Plus,
  Printer,
  QrCode,
  ScanBarcode,
  ShieldCheck,
  UserCircle2,
  Users,
  X,
} from 'lucide-react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import type {
  AppRoute,
  AutopayPayment,
  BillDesignSettings,
  BillingCycle,
  BusinessProfile,
  CloudSyncState,
  IndustryEdition,
  InventoryItem,
  Invoice,
  PaidPlanId,
  Party,
  PaymentStatus,
  StockAdjustmentLog,
  SyncedDevice,
  UsageMetrics,
} from './types/borebill';
import {
  DEFAULT_BILL_DESIGN,
  DEFAULT_BUSINESS_PROFILE,
  DEFAULT_USAGE_METRICS,
} from './data/seedData';
import {
  ADMIN_EMAIL,
  BOREBILL_PLANS,
  createRecurringDeductionPayment,
  deductStockForLines,
  formatINR,
  isSubscriptionAccessAllowed,
  needsAccountSetup,
  processDueMonthlyDeduction,
  resolveRoute,
  routeToPath,
} from './utils/billing';
import {
  type ConnectedPrinterInfo,
  buildEscPosReceiptBytes,
  sendRawBytesToConnectedPrinter,
  triggerDirectWebPrint,
} from './utils/printer';
import {
  type ConnectedScannerInfo,
  attachGlobalHidScannerListener,
} from './utils/scanner';
import {
  adminRecordRecurringDeductionInFirestore,
  adminSetTenantSuspensionInFirestore,
  adminUpdatePaymentStatusInFirestore,
  auth,
  deleteItemInFirestore,
  deletePartyInFirestore,
  ensureUserProfile,
  loadAdminMonitorData,
  pushLocalWorkspaceToCloud,
  registerOrHeartbeatDevice,
  removeDeviceInFirestore,
  saveInvoiceToFirestore,
  saveItemToFirestore,
  savePartyToFirestore,
  saveUserProfileSetupToFirestore,
  saveWorkspaceSettingsToFirestore,
  settleInvoiceInFirestore,
  signInWithGoogle,
  completeGoogleRedirectSignIn,
  signOutGoogle,
  submitAutopayToFirestore,
  subscribeToAdminMonitor,
  subscribeToMultiDeviceWorkspace,
  updateItemStockInFirestore,
} from './lib/firebase';
import {
  type LocalDeviceIdentity,
  getOrCreateLocalDeviceIdentity,
  saveLocalDeviceName,
} from './utils/syncUtils';
import {
  type BrowserNotificationPermission,
  type StockAlertPrefs,
  buildLowStockNotificationCopy,
  detectNewlyTriggeredLowStock,
  dispatchDeviceStockNotification,
  findLowStockItems,
  getBrowserNotificationPermission,
  loadStockAlertPrefs,
  playStockAlertChime,
  requestStockNotificationPermission,
  saveStockAlertPrefs,
} from './utils/stockAlerts';
import { ErrorBoundary } from './components/ErrorBoundary';
import { BilloraLogo } from './components/BilloraLogo';
import { OfflineIndicator, PWAInstallButton } from './hooks/usePWAInstall';
import { PlanSubscriptionGate } from './components/PlanSubscriptionGate';
import { AccountSetupWizard } from './components/AccountSetupWizard';
import { DashboardView } from './components/DashboardView';
import { BarcodePosView } from './components/BarcodePosView';
import { InvoicesView } from './components/InvoicesView';
import { InventoryView } from './components/InventoryView';
import { PartiesView } from './components/PartiesView';
import { ReportsView } from './components/ReportsView';
import { BillDesignerView } from './components/BillDesignerView';
import { BilloraAiView } from './components/BilloraAiView';
import { EcosystemView } from './components/EcosystemView';
import { PricingView } from './components/PricingView';
import { AdminDashboardView } from './components/AdminDashboardView';
import {
  CookieConsentBanner,
  LegalAndSitemapPage,
  NotFoundPage,
} from './components/LegalAndSystemPages';
import { InvoicePreviewModal } from './components/InvoicePreviewModal';
import { UpiAutopayModal } from './components/UpiAutopayModal';
import { AccountAuthModal } from './components/AccountAuthModal';
import { PrinterConnectModal } from './components/PrinterConnectModal';
import { ScannerConnectModal } from './components/ScannerConnectModal';
import { GstVerifyModal } from './components/GstVerifyModal';
import { ContactUsView } from './components/ContactUsView';
import { QuickManualDataModal, type ManualDataTab } from './components/QuickManualDataModal';
import { ScanQrModal } from './components/ScanQrModal';
import { MultiDeviceSyncModal } from './components/MultiDeviceSyncModal';
import { StockAlertsModal } from './components/StockAlertsModal';

const STORAGE_KEY = 'billora_workspace_v3';
const LEGACY_STORAGE_KEY = 'billora_workspace_v2';

interface PersistedWorkspace {
  business: BusinessProfile;
  billDesign: BillDesignSettings;
  usage: UsageMetrics;
  items: InventoryItem[];
  parties: Party[];
  invoices: Invoice[];
  stockLogs: StockAdjustmentLog[];
  payments: AutopayPayment[];
  tenants: BusinessProfile[];
  localShopSession: { identifier: string; verifiedViaOtp: boolean } | null;
  cookieConsent: 'all' | 'essential' | null;
}

function createCleanWorkspace(): PersistedWorkspace {
  return {
    business: { ...DEFAULT_BUSINESS_PROFILE },
    billDesign: { ...DEFAULT_BILL_DESIGN },
    usage: { ...DEFAULT_USAGE_METRICS },
    items: [],
    parties: [],
    invoices: [],
    stockLogs: [],
    payments: [],
    tenants: [],
    localShopSession: null,
    cookieConsent: null,
  };
}

function loadInitialWorkspace(): PersistedWorkspace {
  try {
    // Clear old pre-seeded workspace storage so reset data stays completely clean
    localStorage.removeItem(LEGACY_STORAGE_KEY);
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<PersistedWorkspace>;
      const business = { ...DEFAULT_BUSINESS_PROFILE, ...(parsed.business || {}) };
      return {
        business,
        billDesign: { ...DEFAULT_BILL_DESIGN, ...(parsed.billDesign || {}) },
        usage: { ...DEFAULT_USAGE_METRICS, ...(parsed.usage || {}) },
        items: Array.isArray(parsed.items) ? parsed.items : [],
        parties: Array.isArray(parsed.parties) ? parsed.parties : [],
        invoices: Array.isArray(parsed.invoices) ? parsed.invoices : [],
        stockLogs: Array.isArray(parsed.stockLogs) ? parsed.stockLogs : [],
        payments: Array.isArray(parsed.payments) ? parsed.payments : [],
        tenants: Array.isArray(parsed.tenants) ? parsed.tenants : [],
        localShopSession: parsed.localShopSession ?? null,
        cookieConsent: parsed.cookieConsent ?? null,
      };
    }
  } catch {
    // Corrupted localStorage — fall back cleanly to empty reset state
  }
  return createCleanWorkspace();
}

const ROUTE_TITLES: Record<AppRoute, string> = {
  dashboard: 'Dashboard',
  pos: 'Make My Bill',
  invoices: 'GST Invoices & Bills',
  inventory: 'Stock Inventory & Prices',
  parties: 'Parties & Khata Ledger',
  reports: 'GST Reports & Analytics',
  'bill-designer': 'Bill Designer & Dynamic QR',
  'billora-ai': 'Billora AI Daily Summary',
  ecosystem: 'Billora Ecosystem & Demo',
  pricing: 'Plans & UPI Autopay',
  contact: 'Contact Us (WhatsApp 9265964077)',
  terms: 'Terms & Conditions',
  privacy: 'Privacy Policy',
  'refund-policy': 'Refund Policy',
  cookies: 'Cookie Policy',
  sitemap: 'Sitemap',
  admin: 'Private Admin Console',
  not_found: 'Page Not Found',
};

const GENERAL_NAV_ITEMS: {
  route: AppRoute;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  { route: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { route: 'pos', label: 'Make My Bill', icon: ScanBarcode },
  { route: 'parties', label: 'Parties & Khata', icon: Users },
  { route: 'inventory', label: 'Items & Stock', icon: Boxes },
  { route: 'invoices', label: 'Sales Invoices', icon: FileText },
];

const ACCOUNTING_NAV_ITEMS: {
  route: AppRoute;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  { route: 'bill-designer', label: 'Bill Designer & QR', icon: Palette },
  { route: 'reports', label: 'Reports & GST', icon: BarChart3 },
  { route: 'billora-ai', label: 'Billora AI', icon: Languages },
];

const TOOLS_NAV_ITEMS: {
  route: AppRoute;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  { route: 'ecosystem', label: 'Ecosystem & Demo', icon: Layers },
  { route: 'pricing', label: 'Plans & Autopay', icon: Crown },
  { route: 'contact', label: 'Help & Support', icon: Headphones },
];

function BilloraAppInner() {
  const initial = useMemo(() => loadInitialWorkspace(), []);

  const [route, setRoute] = useState<AppRoute>(() => resolveRoute(window.location.pathname));
  const [attemptedPath, setAttemptedPath] = useState<string>(() => window.location.pathname);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [business, setBusiness] = useState<BusinessProfile>(initial.business);
  const [billDesign, setBillDesign] = useState<BillDesignSettings>(initial.billDesign);
  const [usage, setUsage] = useState<UsageMetrics>(initial.usage);
  const [items, setItems] = useState<InventoryItem[]>(initial.items);
  const [parties, setParties] = useState<Party[]>(initial.parties);
  const [invoices, setInvoices] = useState<Invoice[]>(initial.invoices);
  const [stockLogs, setStockLogs] = useState<StockAdjustmentLog[]>(initial.stockLogs);
  const [payments, setPayments] = useState<AutopayPayment[]>(initial.payments);
  const [tenants, setTenants] = useState<BusinessProfile[]>(initial.tenants);
  const [localShopSession, setLocalShopSession] = useState<{
    identifier: string;
    verifiedViaOtp: boolean;
  } | null>(initial.localShopSession);
  const [cookieConsent, setCookieConsent] = useState<'all' | 'essential' | null>(
    initial.cookieConsent
  );

  // Firebase Auth user & Real-Time Multi-Device Sync State
  const [authUser, setAuthUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [syncState, setSyncState] = useState<CloudSyncState>('local-only');
  const [lastSyncedLabel, setLastSyncedLabel] = useState<string | null>(null);
  const [syncedDevices, setSyncedDevices] = useState<SyncedDevice[]>([]);
  const [currentDevice, setCurrentDevice] = useState<LocalDeviceIdentity>(() =>
    getOrCreateLocalDeviceIdentity()
  );
  const [syncModalOpen, setSyncModalOpen] = useState(false);

  // Mobile & PC Stock Alert Notification State
  const [stockAlertsModalOpen, setStockAlertsModalOpen] = useState(false);
  const [notifPermission, setNotifPermission] = useState<BrowserNotificationPermission>(() =>
    getBrowserNotificationPermission()
  );
  const [stockAlertPrefs, setStockAlertPrefs] = useState<StockAlertPrefs>(() =>
    loadStockAlertPrefs()
  );
  const prevItemsRef = useRef<InventoryItem[]>(initial.items);
  const hasHydratedItemsRef = useRef(false);

  // Hardware peripherals: Printer & Barcode Scanner Machine
  const [connectedPrinter, setConnectedPrinter] = useState<ConnectedPrinterInfo | null>(null);
  const [connectedScanner, setConnectedScanner] = useState<ConnectedScannerInfo | null>(null);
  const [lastHardwareScan, setLastHardwareScan] = useState<{ code: string; seq: number } | null>(
    null
  );

  // Modals & UI actions
  const [previewInvoice, setPreviewInvoice] = useState<Invoice | null>(null);
  const [createInvoiceIntent, setCreateInvoiceIntent] = useState(false);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [printerModalOpen, setPrinterModalOpen] = useState(false);
  const [scannerModalOpen, setScannerModalOpen] = useState(false);
  const [gstVerifyModalOpen, setGstVerifyModalOpen] = useState(false);
  const [quickManualTab, setQuickManualTab] = useState<ManualDataTab | null>(null);
  const [scanQrOpen, setScanQrOpen] = useState(false);
  const [autopayModal, setAutopayModal] = useState<{
    planId: PaidPlanId;
    cycle: BillingCycle;
    reason?: string;
  } | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const syncChannelRef = useRef<BroadcastChannel | null>(null);
  const isApplyingExternalSyncRef = useRef(false);

  const showToast = useCallback((message: string) => {
    setToast(message);
  }, []);

  useEffect(() => {
    if (!toast) return;
    const id = window.setTimeout(() => setToast(null), 4000);
    return () => window.clearTimeout(id);
  }, [toast]);

  // Persist workspace to localStorage & broadcast instantly across open tabs on this device
  useEffect(() => {
    try {
      const payload: PersistedWorkspace = {
        business,
        billDesign,
        usage,
        items,
        parties,
        invoices,
        stockLogs,
        payments,
        tenants,
        localShopSession,
        cookieConsent,
      };
      localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
      if (!isApplyingExternalSyncRef.current && syncChannelRef.current) {
        syncChannelRef.current.postMessage({
          type: 'workspace-updated',
          senderId: currentDevice.deviceId,
          updatedAt: Date.now(),
        });
      }
    } catch {
      // Ignore storage quota issues
    }
  }, [
    business,
    billDesign,
    usage,
    items,
    parties,
    invoices,
    stockLogs,
    payments,
    tenants,
    localShopSession,
    cookieConsent,
    currentDevice.deviceId,
  ]);

  // Same-browser Multi-Tab Real-Time Sync (storage event + BroadcastChannel)
  useEffect(() => {
    const hydrateFromStorage = () => {
      try {
        const raw = localStorage.getItem(STORAGE_KEY);
        if (!raw) return;
        const parsed = JSON.parse(raw) as Partial<PersistedWorkspace>;
        isApplyingExternalSyncRef.current = true;
        if (parsed.business) setBusiness({ ...DEFAULT_BUSINESS_PROFILE, ...parsed.business });
        if (parsed.billDesign) setBillDesign({ ...DEFAULT_BILL_DESIGN, ...parsed.billDesign });
        if (Array.isArray(parsed.items)) setItems(parsed.items);
        if (Array.isArray(parsed.parties)) setParties(parsed.parties);
        if (Array.isArray(parsed.invoices)) setInvoices(parsed.invoices);
        if (Array.isArray(parsed.payments)) setPayments(parsed.payments);
        if (Array.isArray(parsed.tenants)) setTenants(parsed.tenants);
        window.setTimeout(() => {
          isApplyingExternalSyncRef.current = false;
        }, 50);
      } catch {
        isApplyingExternalSyncRef.current = false;
      }
    };

    const onStorage = (e: StorageEvent) => {
      if (e.key === STORAGE_KEY) hydrateFromStorage();
    };
    window.addEventListener('storage', onStorage);

    let channel: BroadcastChannel | null = null;
    if (typeof BroadcastChannel !== 'undefined') {
      try {
        channel = new BroadcastChannel('billora_sync_v1');
        syncChannelRef.current = channel;
        channel.onmessage = () => hydrateFromStorage();
      } catch {
        // ignore unsupported BroadcastChannel
      }
    }

    const onOnline = () => {
      setSyncState((prev) => (authUser ? 'synced' : prev === 'offline' ? 'local-only' : prev));
    };
    const onOffline = () => setSyncState('offline');
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);

    return () => {
      window.removeEventListener('storage', onStorage);
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
      channel?.close();
      syncChannelRef.current = null;
    };
  }, [authUser]);

  // Live Low-Stock Alert Detection & Native Mobile / PC Notification Dispatcher
  const lowStockAlerts = useMemo(() => findLowStockItems(items), [items]);

  useEffect(() => {
    if (!hasHydratedItemsRef.current) {
      hasHydratedItemsRef.current = true;
      prevItemsRef.current = items;
      return;
    }

    const newlyTriggered = detectNewlyTriggeredLowStock(prevItemsRef.current, items);
    prevItemsRef.current = items;

    if (newlyTriggered.length === 0) return;

    const copy = buildLowStockNotificationCopy(newlyTriggered, business.businessName || 'Billora');
    if (stockAlertPrefs.soundEnabled) {
      playStockAlertChime();
    }
    if (stockAlertPrefs.osAlertsEnabled) {
      void dispatchDeviceStockNotification(copy.title, copy.body);
    }
    showToast(`${copy.title} — ${copy.body}`);
  }, [items, business.businessName, stockAlertPrefs, showToast]);

  // Keep tenants array synced only once a shopkeeper submits a plan payment or enters a business name
  useEffect(() => {
    const isRegisteredShop =
      business.activePlan !== 'trial' || Boolean(business.businessName.trim());
    if (!isRegisteredShop) return;
    setTenants((prev) => {
      const exists = prev.some((t) => t.ownerId === business.ownerId);
      if (exists) {
        return prev.map((t) => (t.ownerId === business.ownerId ? business : t));
      }
      return [business, ...prev];
    });
  }, [business]);

  // Domain routing listener
  useEffect(() => {
    const onPopState = () => {
      setAttemptedPath(window.location.pathname);
      setRoute(resolveRoute(window.location.pathname));
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const navigate = useCallback((nextRoute: AppRoute) => {
    const targetPath = routeToPath(nextRoute);
    if (window.location.pathname !== targetPath) {
      window.history.pushState({}, '', targetPath);
    }
    setAttemptedPath(targetPath);
    setRoute(nextRoute);
    setMobileMenuOpen(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  // 1. Firebase Auth state gate
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (user) => {
      setAuthUser(user);
      setAuthReady(true);
      if (!user) {
        setSyncState(navigator.onLine ? 'local-only' : 'offline');
        setSyncedDevices([]);
      }
    });
    return () => unsub();
  }, []);

  // 2. Real-Time Multi-Device Firestore Subscriptions (Phone, Tablet & PC live sync!)
  const authUid = authUser?.uid || null;
  useEffect(() => {
    if (!authReady || !authUid || !authUser) return;

    let cancelled = false;
    let unsubWorkspace: (() => void) | null = null;
    setSyncState('syncing');

    const startLiveSync = async () => {
      try {
        const cloudProfile = await ensureUserProfile(authUser, business);
        if (cancelled) return;
        setBusiness((prev) => ({
          ...cloudProfile,
          activePlan:
            cloudProfile.activePlan !== 'trial' ? cloudProfile.activePlan : prev.activePlan,
          autopayStatus:
            cloudProfile.autopayStatus === 'active'
              ? 'active'
              : prev.autopayStatus === 'active'
                ? 'active'
                : cloudProfile.autopayStatus,
        }));

        await registerOrHeartbeatDevice(authUid, currentDevice).catch(() => undefined);
        if (cancelled) return;

        unsubWorkspace = subscribeToMultiDeviceWorkspace(authUid, {
          onProfile: (profile) => {
            setBusiness((prev) => ({
              ...prev,
              ...profile,
              activePlan: profile.activePlan !== 'trial' ? profile.activePlan : prev.activePlan,
              autopayStatus:
                profile.autopayStatus === 'active'
                  ? 'active'
                  : prev.autopayStatus === 'active' && !profile.accessSuspended
                    ? 'active'
                    : profile.autopayStatus,
            }));
          },
          onItems: (cloudItems) => {
            setItems((prev) => (cloudItems.length > 0 ? cloudItems : prev));
          },
          onParties: (cloudParties) => {
            setParties((prev) => (cloudParties.length > 0 ? cloudParties : prev));
          },
          onInvoices: (cloudInvoices) => {
            setInvoices((prev) => (cloudInvoices.length > 0 ? cloudInvoices : prev));
          },
          onPayments: (cloudPayments) => {
            if (cloudPayments.length > 0) {
              setPayments((prev) => {
                const seen = new Set(cloudPayments.map((p) => p.id));
                return [...cloudPayments, ...prev.filter((p) => !seen.has(p.id))];
              });
            }
          },
          onDevices: (devices) => {
            setSyncedDevices(devices);
          },
          onSettings: (settingsPatch) => {
            setBillDesign((prev) => ({ ...prev, ...settingsPatch }));
          },
          onSyncedTick: () => {
            setSyncState(navigator.onLine ? 'synced' : 'offline');
            setLastSyncedLabel(
              new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
            );
          },
          onSyncError: () => {
            setSyncState(navigator.onLine ? 'error' : 'offline');
          },
        });
      } catch {
        if (!cancelled) {
          setSyncState(navigator.onLine ? 'error' : 'offline');
        }
      }
    };

    void startLiveSync();

    return () => {
      cancelled = true;
      unsubWorkspace?.();
    };
  }, [authReady, authUid]);

  // 3. Real-Time Admin Monitor Subscription (streams live tenants & UPI mandates to /admin across devices)
  const isAdminGoogleUser =
    Boolean(authUser?.emailVerified) && authUser?.email?.toLowerCase() === ADMIN_EMAIL;
  useEffect(() => {
    if (!authReady || !isAdminGoogleUser || route !== 'admin') return;
    const unsub = subscribeToAdminMonitor({
      onPayments: (cloudPayments) => {
        if (cloudPayments.length > 0) {
          setPayments((prev) => {
            const seen = new Set(cloudPayments.map((p) => p.id));
            return [...cloudPayments, ...prev.filter((p) => !seen.has(p.id))];
          });
        }
      },
      onTenants: (cloudTenants) => {
        if (cloudTenants.length > 0) {
          setTenants(cloudTenants);
        }
      },
    });
    return () => unsub();
  }, [authReady, isAdminGoogleUser, route]);

  // AUTOMATIC MONTHLY/YEARLY AUTO-DEBIT CHECK ON APP LOAD:
  // If the shopkeeper's active UPI Autopay bill is due today or earlier, deduct it automatically and advance nextDebitDate.
  useEffect(() => {
    const result = processDueMonthlyDeduction(business);
    if (result.deducted && result.payment) {
      setBusiness(result.updatedBusiness);
      setPayments((prev) => [result.payment!, ...prev]);
      showToast(
        `Monthly UPI Autopay bill (${formatINR(result.payment.amount, false)}) auto-deducted to 9265964077@junio. Next debit: ${result.payment.nextDebitDate}.`
      );
    } else if (result.overdue && !business.billingOverdue) {
      setBusiness(result.updatedBusiness);
    }
  }, [business.ownerId, business.nextDebitDate, business.autopayStatus, business.accessSuspended]);

  // STRICT PLAN PURCHASE & ADMIN NON-PAYMENT SUSPENSION GATE:
  // Shopkeeper can enter the billing app and create bills ONLY after purchasing a plan AND while not suspended by Admin.
  const hasPurchasedPlan = isSubscriptionAccessAllowed(business);

  const trackUsage = useCallback((field: keyof Omit<UsageMetrics, 'lastActiveAt'>, delta = 1) => {
    setUsage((prev) => ({
      ...prev,
      [field]: prev[field] + delta,
      lastActiveAt: new Date().toISOString().slice(0, 16).replace('T', ' '),
    }));
  }, []);

  const handleGoogleSignIn = useCallback(async () => {
    try {
      const user = await signInWithGoogle();
      if (user) showToast('Signed in with Google successfully.');
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Google Sign-In cancelled.';
      showToast(message);
      throw err instanceof Error ? err : new Error(message);
    }
  }, [showToast]);

  // Same as handleGoogleSignIn but never rejects (error is already shown as a toast).
  const handleGoogleSignInQuiet = useCallback(async () => {
    try {
      await handleGoogleSignIn();
    } catch {
      // already surfaced via toast
    }
  }, [handleGoogleSignIn]);

  // Finish Google sign-in when returning from the redirect flow (used when popups are blocked).
  useEffect(() => {
    completeGoogleRedirectSignIn()
      .then((user) => {
        if (user) showToast('Signed in with Google successfully.');
      })
      .catch((err) => {
        showToast(err instanceof Error ? err.message : 'Google Sign-In failed.');
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleSignOut = useCallback(async () => {
    try {
      if (authUser) await signOutGoogle();
    } catch {
      // ignore
    }
    setLocalShopSession(null);
    showToast('Signed out of Billora account.');
  }, [authUser, showToast]);

  const handleSyncNowAndPushLocal = useCallback(async () => {
    if (!authUser) {
      await handleGoogleSignInQuiet();
      return;
    }
    setSyncState('syncing');
    try {
      const pushed = await pushLocalWorkspaceToCloud(authUser.uid, {
        business,
        billDesign,
        items,
        parties,
        invoices,
      });
      await registerOrHeartbeatDevice(authUser.uid, currentDevice);
      setSyncState('synced');
      setLastSyncedLabel(
        new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
      );
      const totalPushed =
        pushed.uploadedItems + pushed.uploadedParties + pushed.uploadedInvoices;
      showToast(
        totalPushed > 0
          ? `Synced! Uploaded ${pushed.uploadedItems} item(s), ${pushed.uploadedParties} party(ies), ${pushed.uploadedInvoices} bill(s) to all devices.`
          : 'All devices are up to date with Firestore Cloud.'
      );
    } catch {
      setSyncState('error');
      showToast('Cloud sync failed. Check internet connection and try again.');
    }
  }, [authUser, billDesign, business, currentDevice, handleGoogleSignInQuiet, invoices, items, parties, showToast]);

  const handleRenameCurrentDevice = useCallback(
    async (nextName: string) => {
      const clean = saveLocalDeviceName(nextName);
      if (!clean) return;
      const updatedDevice: LocalDeviceIdentity = { ...currentDevice, deviceName: clean };
      setCurrentDevice(updatedDevice);
      if (authUser) {
        await registerOrHeartbeatDevice(authUser.uid, updatedDevice).catch(() => undefined);
      }
      showToast(`Device renamed to "${clean}".`);
    },
    [authUser, currentDevice, showToast]
  );

  const handleRemoveSyncedDevice = useCallback(
    async (deviceId: string) => {
      if (!authUser) return;
      await removeDeviceInFirestore(authUser.uid, deviceId).catch(() => undefined);
      showToast('Removed device from synced list.');
    },
    [authUser, showToast]
  );

  const handleRequestStockNotificationPermission = useCallback(async () => {
    const nextPerm = await requestStockNotificationPermission();
    setNotifPermission(nextPerm);
    if (nextPerm === 'granted') {
      const updatedPrefs = { ...stockAlertPrefs, osAlertsEnabled: true };
      setStockAlertPrefs(updatedPrefs);
      saveStockAlertPrefs(updatedPrefs);
      await dispatchDeviceStockNotification(
        `${business.businessName || 'Billora'} Alerts Enabled`,
        'You will now receive instant Mobile & PC alerts whenever any product runs low on stock.',
        'billora-alerts-enabled'
      );
      showToast('Mobile & PC stock alert notifications enabled!');
    } else if (nextPerm === 'denied') {
      showToast('Notifications blocked by browser. In-app stock alerts remain active.');
    }
  }, [business.businessName, showToast, stockAlertPrefs]);

  const handleUpdateStockAlertPrefs = useCallback((next: StockAlertPrefs) => {
    setStockAlertPrefs(next);
    saveStockAlertPrefs(next);
  }, []);

  const handleSendTestStockNotification = useCallback(async () => {
    const copy =
      lowStockAlerts.length > 0
        ? buildLowStockNotificationCopy(lowStockAlerts, business.businessName || 'Billora')
        : {
            title: `${business.businessName || 'Billora'} · Test Stock Alert`,
            body: 'Mobile & PC low-stock notifications are working! You will be alerted automatically when stock drops.',
          };
    if (stockAlertPrefs.soundEnabled) playStockAlertChime();
    const sentNative = await dispatchDeviceStockNotification(
      copy.title,
      copy.body,
      `billora-test-${Date.now()}`
    );
    showToast(
      sentNative
        ? `Sent Mobile/PC alert: ${copy.title}`
        : `${copy.title} — ${copy.body}`
    );
  }, [business.businessName, lowStockAlerts, showToast, stockAlertPrefs.soundEnabled]);

  const handleRefreshAdminCloud = useCallback(async () => {
    if (!authUser || authUser.email?.toLowerCase() !== ADMIN_EMAIL) return;
    try {
      const data = await loadAdminMonitorData();
      if (data.payments.length > 0) {
        setPayments((prev) => {
          const seen = new Set(data.payments.map((p) => p.id));
          return [...data.payments, ...prev.filter((p) => !seen.has(p.id))];
        });
      }
      if (data.tenants.length > 0) setTenants(data.tenants);
      showToast('Synced live Firestore tenants & UPI settlements.');
    } catch {
      showToast('Showing local workspace settlements (cloud sync requires admin Google sign-in).');
    }
  }, [authUser, showToast]);

  // UPI Autopay Submission -> Marks Payment Pending Admin Confirmation (workspace stays locked until Admin confirms!)
  const handleSubmitAutopay = useCallback(
    (payment: AutopayPayment) => {
      const pendingPaymentRecord: AutopayPayment = {
        ...payment,
        status: 'pending',
      };
      setPayments((prev) => [pendingPaymentRecord, ...prev]);
      setBusiness((prev) => ({
        ...prev,
        businessName: payment.businessName || prev.businessName,
        email: payment.customerEmail || prev.email,
        activePlan: payment.planId,
        billingCycle: payment.billingCycle,
        autopayStatus: 'pending',
        accessSuspended: false,
        suspendedReason: undefined,
        suspendedAt: undefined,
        billingOverdue: false,
        autoDebitEnabled: true,
        lastBillingDate: payment.createdAt,
        nextDebitDate: payment.nextDebitDate,
        payerUpiId: payment.payerUpiId,
      }));
      setAutopayModal(null);
      window.scrollTo({ top: 0, behavior: 'smooth' });

      if (authUser) {
        void submitAutopayToFirestore(authUser.uid, pendingPaymentRecord).catch(() => undefined);
      }

      const planLabel = BOREBILL_PLANS[payment.planId].name;
      showToast(
        `${planLabel} payment submitted (UTR ${payment.utrNumber}). Waiting for Billora Admin confirmation to unlock account setup.`
      );
    },
    [authUser, showToast]
  );

  // Account & Bill Setup Completion (after Admin confirms payment)
  const handleCompleteAccountSetup = useCallback(
    (updatedBusiness: BusinessProfile, updatedBillDesign: BillDesignSettings) => {
      const finalizedBusiness: BusinessProfile = {
        ...updatedBusiness,
        accountSetupCompleted: true,
      };
      setBusiness(finalizedBusiness);
      setBillDesign(updatedBillDesign);
      if (authUser) {
        void saveUserProfileSetupToFirestore(authUser.uid, finalizedBusiness).catch(
          () => undefined
        );
        void saveWorkspaceSettingsToFirestore(authUser.uid, updatedBillDesign).catch(
          () => undefined
        );
      }
      showToast(
        `Account setup saved for ${finalizedBusiness.businessName}! Your bill format and QR are ready.`
      );
      navigate('dashboard');
    },
    [authUser, navigate, showToast]
  );

  // Admin: Reset All Workspace Data cleanly
  const handleAdminResetAllData = useCallback(() => {
    try {
      localStorage.removeItem(STORAGE_KEY);
      localStorage.removeItem(LEGACY_STORAGE_KEY);
    } catch {
      // ignore storage error
    }
    const clean = createCleanWorkspace();
    setBusiness(clean.business);
    setBillDesign(clean.billDesign);
    setUsage(clean.usage);
    setItems(clean.items);
    setParties(clean.parties);
    setInvoices(clean.invoices);
    setStockLogs(clean.stockLogs);
    setPayments(clean.payments);
    setTenants(clean.tenants);
    setLocalShopSession(null);
    setPreviewInvoice(null);
    showToast('All Billora data has been reset to a clean empty workspace.');
  }, [showToast]);

  const handleAdminUpdatePayment = useCallback(
    (payment: AutopayPayment, status: PaymentStatus, note: string) => {
      setPayments((prev) =>
        prev.map((p) => (p.id === payment.id ? { ...p, status, adminNote: note } : p))
      );
      const isRevoked = status === 'revoked' || status === 'refunded';
      const nextAutopay =
        status === 'verified' ? 'active' : isRevoked ? 'paused' : 'pending';

      setTenants((prev) =>
        prev.map((t) =>
          t.ownerId === payment.ownerId || t.businessName === payment.businessName
            ? {
                ...t,
                activePlan: payment.planId,
                billingCycle: payment.billingCycle,
                autopayStatus: nextAutopay,
                accessSuspended: isRevoked ? true : status === 'verified' ? false : t.accessSuspended,
                suspendedReason: isRevoked ? `Payment ${status}: ${note}` : undefined,
                billingOverdue: isRevoked,
                nextDebitDate: status === 'verified' ? payment.nextDebitDate : t.nextDebitDate,
              }
            : t
        )
      );

      if (
        payment.ownerId === business.ownerId ||
        payment.businessName === business.businessName
      ) {
        setBusiness((prev) => ({
          ...prev,
          activePlan: payment.planId,
          billingCycle: payment.billingCycle,
          autopayStatus: nextAutopay,
          accessSuspended: isRevoked ? true : status === 'verified' ? false : prev.accessSuspended,
          suspendedReason: isRevoked ? `Payment ${status}: ${note}` : undefined,
          billingOverdue: isRevoked,
          nextDebitDate: status === 'verified' ? payment.nextDebitDate : prev.nextDebitDate,
        }));
      }
      if (authUser && authUser.email?.toLowerCase() === ADMIN_EMAIL) {
        void adminUpdatePaymentStatusInFirestore(payment, status, note).catch(() => undefined);
      }
      showToast(`Mandate ${payment.utrNumber} marked as ${status}.`);
    },
    [authUser, business.businessName, business.ownerId, showToast]
  );

  // Admin: Stop or Restore Customer App Usage when unpaid
  const handleAdminToggleTenantSuspension = useCallback(
    (tenant: BusinessProfile, suspend: boolean, reason?: string) => {
      const effectiveReason =
        reason ||
        'Monthly subscription bill is unpaid. Settle via UPI Autopay (9265964077@junio) to resume Billora.';
      const suspendedAt = suspend ? new Date().toISOString().slice(0, 19).replace('T', ' ') : undefined;

      const patchTenant = (t: BusinessProfile): BusinessProfile => ({
        ...t,
        accessSuspended: suspend,
        suspendedReason: suspend ? effectiveReason : undefined,
        suspendedAt,
        autopayStatus: suspend ? 'paused' : t.activePlan !== 'trial' ? 'active' : t.autopayStatus,
        billingOverdue: suspend ? true : false,
      });

      setTenants((prev) =>
        prev.map((t) => (t.ownerId === tenant.ownerId ? patchTenant(t) : t))
      );

      if (tenant.ownerId === business.ownerId) {
        setBusiness((prev) => patchTenant(prev));
      }

      if (authUser && authUser.email?.toLowerCase() === ADMIN_EMAIL) {
        void adminSetTenantSuspensionInFirestore(tenant.ownerId, suspend, effectiveReason).catch(
          () => undefined
        );
      }

      showToast(
        suspend
          ? `App usage STOPPED for ${tenant.businessName}. Customer is locked out until payment is settled.`
          : `App access RESTORED for ${tenant.businessName}.`
      );
    },
    [authUser, business.ownerId, showToast]
  );

  // Admin: Deduct Monthly/Yearly Bill for a single customer right now via UPI Autopay
  const handleAdminDeductTenantBill = useCallback(
    (tenant: BusinessProfile) => {
      const payment = createRecurringDeductionPayment(tenant);
      const updatedTenant: BusinessProfile = {
        ...tenant,
        activePlan: payment.planId,
        autopayStatus: 'active',
        accessSuspended: false,
        suspendedReason: undefined,
        suspendedAt: undefined,
        billingOverdue: false,
        autoDebitEnabled: true,
        lastBillingDate: payment.createdAt,
        nextDebitDate: payment.nextDebitDate,
      };

      setPayments((prev) => [payment, ...prev]);
      setTenants((prev) =>
        prev.map((t) => (t.ownerId === tenant.ownerId ? updatedTenant : t))
      );
      if (tenant.ownerId === business.ownerId) {
        setBusiness(updatedTenant);
      }
      if (authUser && authUser.email?.toLowerCase() === ADMIN_EMAIL) {
        void adminRecordRecurringDeductionInFirestore(updatedTenant, payment).catch(() => undefined);
      }

      showToast(
        `Deducted ${formatINR(payment.amount, false)} (${payment.billingCycle}) from ${tenant.businessName} -> 9265964077@junio. Next debit: ${payment.nextDebitDate}.`
      );
    },
    [authUser, business.ownerId, showToast]
  );

  // Admin: Batch-run all due monthly/yearly auto-deductions across all tenants
  const handleRunMonthlyBillingCycle = useCallback(() => {
    const newPayments: AutopayPayment[] = [];
    let overdueCount = 0;

    const nextTenants = tenants.map((t) => {
      const res = processDueMonthlyDeduction(t);
      if (res.deducted && res.payment) {
        newPayments.push(res.payment);
        if (authUser && authUser.email?.toLowerCase() === ADMIN_EMAIL) {
          void adminRecordRecurringDeductionInFirestore(res.updatedBusiness, res.payment).catch(
            () => undefined
          );
        }
      } else if (res.overdue) {
        overdueCount += 1;
      }
      return res.updatedBusiness;
    });

    setTenants(nextTenants);
    const updatedCurrent = nextTenants.find((t) => t.ownerId === business.ownerId);
    if (updatedCurrent) {
      setBusiness(updatedCurrent);
    }
    if (newPayments.length > 0) {
      setPayments((prev) => [...newPayments, ...prev]);
      const totalCollected = newPayments.reduce((s, p) => s + p.amount, 0);
      showToast(
        `Monthly Billing Cycle complete: Auto-deducted ${newPayments.length} customer(s) (${formatINR(totalCollected, false)} to 9265964077@junio). ${overdueCount > 0 ? `${overdueCount} unpaid account(s) flagged Overdue.` : ''}`
      );
    } else if (overdueCount > 0) {
      showToast(
        `${overdueCount} unpaid account(s) are Overdue (Autopay paused). Click "Stop App Usage" to block unpaid access.`
      );
    } else {
      showToast('All active customers are paid up-to-date. No due monthly bills pending today.');
    }
  }, [authUser, business.ownerId, showToast, tenants]);

  // Invoice & POS Creation (strictly guarded by purchased plan)
  const handleCreateOrCompleteSale = useCallback(
    (invoice: Invoice, soldLines: { itemId: string; qty: number }[], isPos = false) => {
      if (!hasPurchasedPlan) {
        setAutopayModal({
          planId: 'growth',
          cycle: 'yearly',
          reason: 'Purchase a Billora plan via UPI Autopay before creating bills.',
        });
        return;
      }

      setInvoices((prev) => [invoice, ...prev]);

      // Deduct stock and append Stock Movement Audit Ledger entries
      if (soldLines.length > 0 && invoice.invoiceType !== 'quotation') {
        const nowStr = new Date().toISOString().slice(0, 16).replace('T', ' ');
        const newLogs: StockAdjustmentLog[] = [];
        setItems((prevItems) => {
          const updated = deductStockForLines(prevItems, soldLines);
          for (const sold of soldLines) {
            const after = updated.find((i) => i.id === sold.itemId);
            if (after) {
              newLogs.push({
                id: `stk-${Date.now()}-${sold.itemId}`,
                itemId: after.id,
                itemName: after.name,
                barcode: after.barcode,
                deltaQty: -sold.qty,
                resultingQty: after.stockQty,
                reason: 'Sale Out',
                createdAt: nowStr,
              });
              if (authUser) {
                void updateItemStockInFirestore(authUser.uid, after.id, after.stockQty).catch(
                  () => undefined
                );
              }
            }
          }
          return updated;
        });
        if (newLogs.length > 0) {
          setStockLogs((prev) => [...newLogs, ...prev].slice(0, 200));
        }
      }

      // Update party balance if unpaid / credit
      if (invoice.balanceDue > 0) {
        setParties((prev) =>
          prev.map((p) => {
            if (p.id !== invoice.partyId) return p;
            const nextParty = { ...p, balance: Number((p.balance + invoice.balanceDue).toFixed(2)) };
            if (authUser) {
              void savePartyToFirestore(authUser.uid, nextParty, false).catch(() => undefined);
            }
            return nextParty;
          })
        );
      }

      if (authUser) {
        void saveInvoiceToFirestore(authUser.uid, invoice).catch(() => undefined);
      }

      trackUsage('invoicesCreated', 1);
      setPreviewInvoice(invoice);

      // Auto-print POS bill directly if enabled in Printer settings
      if (isPos && billDesign.autoPrintPos) {
        if (connectedPrinter && connectedPrinter.transport !== 'browser') {
          const bytes = buildEscPosReceiptBytes({
            invoice,
            business,
            billDesign,
            paperWidth: billDesign.thermalPaperWidth,
          });
          void sendRawBytesToConnectedPrinter(bytes)
            .then((ok) => {
              if (ok) {
                trackUsage('billsPrinted', 1);
                showToast(`Auto-printed ${invoice.invoiceNumber} on ${connectedPrinter.name}.`);
              }
            })
            .catch(() => undefined);
        } else {
          window.setTimeout(() => {
            trackUsage('billsPrinted', 1);
            triggerDirectWebPrint();
          }, 250);
        }
      }
    },
    [
      authUser,
      billDesign,
      business,
      connectedPrinter,
      hasPurchasedPlan,
      showToast,
      trackUsage,
    ]
  );

  const handleMarkInvoicePaid = useCallback(
    (invoiceId: string) => {
      const target = invoices.find((inv) => inv.id === invoiceId);
      if (!target || target.status === 'paid') return;

      const settledDue = target.balanceDue;
      setInvoices((prev) =>
        prev.map((inv) =>
          inv.id === invoiceId
            ? { ...inv, status: 'paid', paidAmount: inv.grandTotal, balanceDue: 0 }
            : inv
        )
      );
      setPreviewInvoice((prev) =>
        prev && prev.id === invoiceId
          ? { ...prev, status: 'paid', paidAmount: prev.grandTotal, balanceDue: 0 }
          : prev
      );
      if (settledDue > 0) {
        setParties((prev) =>
          prev.map((p) => {
            if (p.id !== target.partyId) return p;
            const nextParty = { ...p, balance: Number((p.balance - settledDue).toFixed(2)) };
            if (authUser) {
              void savePartyToFirestore(authUser.uid, nextParty, false).catch(() => undefined);
            }
            return nextParty;
          })
        );
      }
      if (authUser) {
        void settleInvoiceInFirestore(
          authUser.uid,
          invoiceId,
          target.grandTotal,
          target.paymentMode
        ).catch(() => undefined);
      }
      showToast(`Invoice ${target.invoiceNumber} marked as Paid.`);
    },
    [authUser, invoices, showToast]
  );

  // Inventory CRUD (Add, Edit Price/Stock, Adjust Stock, Delete)
  const handleAddItem = useCallback(
    (item: InventoryItem) => {
      setItems((prev) => [item, ...prev]);
      if (authUser) {
        void saveItemToFirestore(authUser.uid, item, true).catch(() => undefined);
      }
      showToast(`Added "${item.name}" (${item.barcode}) to inventory.`);
    },
    [authUser, showToast]
  );

  const handleEditItem = useCallback(
    (updatedItem: InventoryItem) => {
      const previous = items.find((i) => i.id === updatedItem.id);
      setItems((prev) => prev.map((i) => (i.id === updatedItem.id ? updatedItem : i)));
      if (previous && previous.stockQty !== updatedItem.stockQty) {
        const delta = updatedItem.stockQty - previous.stockQty;
        setStockLogs((prev) => [
          {
            id: `stk-${Date.now()}`,
            itemId: updatedItem.id,
            itemName: updatedItem.name,
            barcode: updatedItem.barcode,
            deltaQty: delta,
            resultingQty: updatedItem.stockQty,
            reason: 'Manual Audit',
            createdAt: new Date().toISOString().slice(0, 16).replace('T', ' '),
          },
          ...prev,
        ]);
      }
      if (authUser) {
        void saveItemToFirestore(authUser.uid, updatedItem, false).catch(() => undefined);
      }
      showToast(`Updated "${updatedItem.name}" price & inventory.`);
    },
    [authUser, items, showToast]
  );

  const handleUpdateStock = useCallback(
    (itemId: string, newQty: number, reason: StockAdjustmentLog['reason'] = 'Manual Audit') => {
      const target = items.find((i) => i.id === itemId);
      if (!target) return;
      const safeQty = Math.max(0, newQty);
      const delta = safeQty - target.stockQty;
      setItems((prev) =>
        prev.map((i) => (i.id === itemId ? { ...i, stockQty: safeQty } : i))
      );
      if (delta !== 0) {
        setStockLogs((prev) => [
          {
            id: `stk-${Date.now()}`,
            itemId: target.id,
            itemName: target.name,
            barcode: target.barcode,
            deltaQty: delta,
            resultingQty: safeQty,
            reason,
            createdAt: new Date().toISOString().slice(0, 16).replace('T', ' '),
          },
          ...prev,
        ]);
      }
      if (authUser) {
        void updateItemStockInFirestore(authUser.uid, itemId, safeQty).catch(() => undefined);
      }
      showToast(`Stock updated for ${target.name}: ${safeQty} ${target.unit}.`);
    },
    [authUser, items, showToast]
  );

  const handleDeleteItem = useCallback(
    (itemId: string) => {
      setItems((prev) => prev.filter((i) => i.id !== itemId));
      if (authUser) {
        void deleteItemInFirestore(authUser.uid, itemId).catch(() => undefined);
      }
      showToast('Removed item from catalog.');
    },
    [authUser, showToast]
  );

  // Party Khata handlers
  const handleAddParty = useCallback(
    (party: Party) => {
      setParties((prev) => [party, ...prev]);
      if (authUser) {
        void savePartyToFirestore(authUser.uid, party, true).catch(() => undefined);
      }
      showToast(`Added party "${party.name}".`);
    },
    [authUser, showToast]
  );

  const handleEditParty = useCallback(
    (updatedParty: Party) => {
      setParties((prev) => prev.map((p) => (p.id === updatedParty.id ? updatedParty : p)));
      if (authUser) {
        void savePartyToFirestore(authUser.uid, updatedParty, false).catch(() => undefined);
      }
      showToast(`Updated party "${updatedParty.name}".`);
    },
    [authUser, showToast]
  );

  const handleDeleteParty = useCallback(
    (partyId: string) => {
      setParties((prev) => prev.filter((p) => p.id !== partyId));
      if (authUser) {
        void deletePartyInFirestore(authUser.uid, partyId).catch(() => undefined);
      }
      showToast('Removed party from Khata.');
    },
    [authUser, showToast]
  );

  const handleRecordPartyPayment = useCallback(
    (partyId: string, deltaAmount: number) => {
      setParties((prev) =>
        prev.map((p) => {
          if (p.id !== partyId) return p;
          const next = { ...p, balance: Number((p.balance + deltaAmount).toFixed(2)) };
          if (authUser) {
            void savePartyToFirestore(authUser.uid, next, false).catch(() => undefined);
          }
          return next;
        })
      );
      showToast(
        deltaAmount > 0
          ? `Increased To Collect balance by ${formatINR(deltaAmount)}.`
          : `Updated Khata balance by ${formatINR(Math.abs(deltaAmount))}.`
      );
    },
    [authUser, showToast]
  );

  const handleSetShopUpiIdFromQr = useCallback(
    (upiId: string) => {
      setBillDesign((prev) => {
        const next: BillDesignSettings = {
          ...prev,
          shopUpiId: upiId,
          showShopUpiQr: true,
          qrMode: prev.qrMode === 'uploaded' ? 'both' : 'dynamic',
        };
        if (authUser) {
          void saveWorkspaceSettingsToFirestore(authUser.uid, next).catch(() => undefined);
        }
        return next;
      });
      showToast(`Shop Payment QR updated to ${upiId}.`);
    },
    [authUser, showToast]
  );

  const handleApplyIndustryEdition = useCallback(
    (edition: IndustryEdition) => {
      setBusiness((prev) => ({ ...prev, industryEdition: edition.id }));
      showToast(`Switched workspace template to ${edition.name}.`);
    },
    [showToast]
  );

  const handleHardwareBarcodeReceived = useCallback(
    (code: string) => {
      setLastHardwareScan((prev) => ({ code, seq: (prev?.seq || 0) + 1 }));
      trackUsage('barcodesScanned', 1);
      if (route !== 'pos' && route !== 'inventory' && hasPurchasedPlan) {
        navigate('pos');
      }
    },
    [hasPurchasedPlan, navigate, route, trackUsage]
  );

  // Global USB / 2.4GHz / Bluetooth HID Barcode Gun Listener across non-POS views
  useEffect(() => {
    if (!hasPurchasedPlan || needsAccountSetup(business)) return;
    if (route === 'pos' || scannerModalOpen || scanQrOpen) return;
    return attachGlobalHidScannerListener({
      onScan: (code) => {
        handleHardwareBarcodeReceived(code);
      },
    });
  }, [
    business,
    handleHardwareBarcodeReceived,
    hasPurchasedPlan,
    route,
    scanQrOpen,
    scannerModalOpen,
  ]);

  const previewCustomerPhone = useMemo(() => {
    if (!previewInvoice) return '';
    return parties.find((p) => p.id === previewInvoice.partyId)?.phone || '';
  }, [parties, previewInvoice]);

  const signedInLabel =
    authUser?.displayName || authUser?.email || localShopSession?.identifier || null;

  const isLegalRoute =
    route === 'terms' ||
    route === 'privacy' ||
    route === 'refund-policy' ||
    route === 'cookies' ||
    route === 'sitemap';

  // Pending payment submitted by this shopkeeper awaiting Admin confirmation
  const pendingPayment = useMemo(
    () =>
      payments.find(
        (p) =>
          p.status === 'pending' &&
          (p.ownerId === business.ownerId ||
            (business.businessName && p.businessName === business.businessName))
      ) || null,
    [payments, business.ownerId, business.businessName]
  );

  const requiresAccountSetup = needsAccountSetup(business);

  // 1. PRIVATE ADMIN ROUTE (Never linked publicly in header, sidebar, footer, or sitemap)
  if (route === 'admin') {
    return (
      <>
        <AdminDashboardView
          authUser={authUser}
          payments={payments}
          tenants={tenants}
          usage={usage}
          onSignInGoogle={handleGoogleSignInQuiet}
          onRefreshCloud={handleRefreshAdminCloud}
          onUpdatePaymentStatus={handleAdminUpdatePayment}
          onToggleTenantSuspension={handleAdminToggleTenantSuspension}
          onDeductTenantMonthlyBill={handleAdminDeductTenantBill}
          onRunMonthlyBillingCycle={handleRunMonthlyBillingCycle}
          onResetAllData={handleAdminResetAllData}
          onNavigate={navigate}
        />
        {toast && (
          <div className="fixed bottom-5 right-5 z-50 bg-[#0B3A66] text-white text-xs font-medium px-4 py-2.5 rounded-lg shadow-lg">
            {toast}
          </div>
        )}
      </>
    );
  }

  // 2. PUBLIC LEGAL PAGES, CONTACT US, SITEMAP & 404 PAGE WHEN NOT YET SUBSCRIBED
  if (!hasPurchasedPlan && (isLegalRoute || route === 'contact' || route === 'not_found')) {
    return (
      <div className="min-h-screen bg-[#F7F9FC] flex flex-col">
        <header className="bg-white border-b border-slate-200 px-6 h-16 flex items-center justify-between">
          <button
            type="button"
            onClick={() => navigate('dashboard')}
            className="flex items-center gap-2.5"
          >
            <BilloraLogo size={32} />
            <span className="text-lg font-extrabold text-[#0B3A66]">Billora</span>
          </button>
          <button
            type="button"
            onClick={() => navigate('dashboard')}
            className="px-3.5 py-2 bg-[#1C92F1] text-white text-xs font-semibold rounded-lg hover:bg-[#127CD4]"
          >
            View Plans &amp; Enter App
          </button>
        </header>
        <main className="flex-1 p-6">
          {route === 'not_found' ? (
            <NotFoundPage attemptedPath={attemptedPath} onNavigate={navigate} />
          ) : route === 'contact' ? (
            <ContactUsView defaultShopName={business.businessName} />
          ) : (
            <LegalAndSitemapPage route={route} onNavigate={navigate} />
          )}
        </main>
      </div>
    );
  }

  // 3. STRICT PLAN-GATED ENTRY: Before Admin confirms plan payment, user cannot enter the billing app or create bills
  if (!hasPurchasedPlan) {
    return (
      <>
        <OfflineIndicator />
        <PlanSubscriptionGate
          business={business}
          authUser={authUser}
          localShopSession={localShopSession}
          pendingPayment={pendingPayment}
          attemptedRouteLabel={route !== 'dashboard' && route !== 'pricing' ? ROUTE_TITLES[route] : undefined}
          onSelectPlanForPayment={(planId, cycle) => setAutopayModal({ planId, cycle })}
          onOpenAuth={() => setAuthModalOpen(true)}
          onNavigate={navigate}
        />

        {autopayModal && (
          <UpiAutopayModal
            planId={autopayModal.planId}
            initialCycle={autopayModal.cycle}
            reason={autopayModal.reason}
            business={business}
            onClose={() => setAutopayModal(null)}
            onNavigateLegal={(r) => {
              setAutopayModal(null);
              navigate(r);
            }}
            onSubmitPayment={handleSubmitAutopay}
          />
        )}

        {authModalOpen && (
          <AccountAuthModal
            authUser={authUser}
            localShopSession={localShopSession}
            onClose={() => setAuthModalOpen(false)}
            onGoogleLogin={handleGoogleSignIn}
            onSignOut={handleSignOut}
            onLocalAuthSuccess={(identifier, verifiedViaOtp) => {
              setLocalShopSession({ identifier, verifiedViaOtp });
              setAuthModalOpen(false);
              showToast(`Authenticated as ${identifier}. Select a plan to enter Billora.`);
            }}
          />
        )}

        {!cookieConsent && (
          <CookieConsentBanner
            onAccept={(level) => setCookieConsent(level)}
            onOpenCookiePolicy={() => navigate('cookies')}
          />
        )}

        {toast && (
          <div className="fixed bottom-5 left-5 z-50 bg-[#0B3A66] text-white text-xs font-medium px-4 py-2.5 rounded-lg shadow-lg">
            {toast}
          </div>
        )}
      </>
    );
  }

  // 3.5 POST-ADMIN-CONFIRMATION ACCOUNT & BILL SETUP PROCESS
  // Right after Admin confirms payment, guide shopkeeper to add address, contact, raw/Canva/own-made bill, optional logo & QR
  if (requiresAccountSetup) {
    return (
      <>
        <OfflineIndicator />
        <AccountSetupWizard
          business={business}
          billDesign={billDesign}
          onCompleteSetup={handleCompleteAccountSetup}
        />
        {toast && (
          <div className="fixed bottom-5 left-5 z-50 bg-[#0B3A66] text-white text-xs font-medium px-4 py-2.5 rounded-lg shadow-lg">
            {toast}
          </div>
        )}
      </>
    );
  }

  // 4. FULL AUTHENTICATED & PLAN-UNLOCKED BILLORA WORKSPACE
  // Minimalist light-neutral sidebar (#F7F7F8) + pure white elevated workspace card + crisp breadcrumb header
  const activePlanLabel =
    business.activePlan !== 'trial' ? BOREBILL_PLANS[business.activePlan].name : 'Starter';
  const shopDisplayName = business.businessName || 'My Shop';
  const shopInitials =
    shopDisplayName
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((w) => w[0]?.toUpperCase() || '')
      .join('') || 'BL';
  const openCollectPartiesCount = parties.filter((p) => p.balance > 0).length;

  const renderNavGroup = (
    itemsList: {
      route: AppRoute;
      label: string;
      icon: React.ComponentType<{ className?: string }>;
    }[]
  ) =>
    itemsList.map(({ route: itemRoute, label, icon: Icon }) => {
      const active = route === itemRoute;
      return (
        <button
          key={itemRoute}
          type="button"
          onClick={() => navigate(itemRoute)}
          className={`w-full flex items-center justify-between gap-2 px-3 py-2 rounded-xl text-[13px] transition-colors duration-150 ${
            active
              ? 'bg-white text-[#111827] font-semibold shadow-[0_1px_2px_rgba(17,24,39,0.06)] border border-[#ECEEF2]'
              : 'text-[#4B5563] hover:bg-[#EFEFF2] hover:text-[#111827] font-medium border border-transparent'
          }`}
        >
          <span className="flex items-center gap-2.5 min-w-0">
            <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-[#111827]' : 'text-[#6B7280]'}`} />
            <span className="truncate">{label}</span>
          </span>
          {itemRoute === 'dashboard' && (
            <span className="hidden sm:inline-flex items-center gap-0.5 text-[10px] font-medium text-[#9CA3AF]">
              <span className="px-1 py-0.5 rounded bg-[#EFEFF2] text-[#6B7280]">⌘</span>
              <span className="px-1 py-0.5 rounded bg-[#EFEFF2] text-[#6B7280]">M</span>
            </span>
          )}
          {itemRoute === 'parties' && openCollectPartiesCount > 0 && (
            <span className="w-5 h-5 rounded-full bg-[#111827] text-white text-[10px] font-semibold inline-flex items-center justify-center shrink-0">
              {openCollectPartiesCount}
            </span>
          )}
        </button>
      );
    });

  return (
    <div className="min-h-screen bg-[#F5F5F7] flex text-[#111827]">
      <OfflineIndicator />

      {/* Mobile Sidebar Drawer Backdrop */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-40 bg-slate-950/35 backdrop-blur-[1px] lg:hidden"
          onClick={() => setMobileMenuOpen(false)}
        />
      )}

      {/* Left Sidebar Navigation (Clean Light Warm-Gray #F7F7F8 Rail — ZERO Admin Links) */}
      <aside
        className={`fixed lg:sticky top-0 left-0 z-40 h-screen w-[244px] bg-[#F7F7F8] text-[#111827] border-r border-[#EAECEF] flex flex-col shrink-0 transition-transform duration-200 ${
          mobileMenuOpen ? 'translate-x-0 shadow-2xl' : '-translate-x-full lg:translate-x-0'
        }`}
      >
        {/* Minimal Brand Mark Row */}
        <div className="px-4 py-4 flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => navigate('dashboard')}
            className="flex items-center gap-2.5 text-left min-w-0"
          >
            <span className="w-8 h-8 rounded-full bg-[#111827] text-white text-xs font-extrabold flex items-center justify-center shrink-0 tracking-tight">
              B
            </span>
            <span className="text-[15px] font-bold tracking-tight text-[#111827] truncate">
              Billora
            </span>
          </button>
          <button
            type="button"
            onClick={() => setMobileMenuOpen(false)}
            aria-label="Close navigation menu"
            className="p-1.5 text-[#6B7280] hover:text-[#111827] lg:hidden"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Primary Quick Action Pill (Make My Bill) */}
        <div className="px-3 pb-3">
          <button
            type="button"
            data-testid="sidebar-make-my-bill-btn"
            onClick={() => navigate('pos')}
            className="w-full py-2.5 px-3.5 bg-[#111827] hover:bg-[#1F2937] text-white text-xs font-semibold rounded-xl inline-flex items-center justify-center gap-1.5 shadow-xs transition-colors cursor-pointer"
          >
            <ScanBarcode className="w-3.5 h-3.5" />
            Make My Bill
          </button>
        </div>

        {/* Grouped Main Navigation Rail */}
        <nav aria-label="Billora workspace navigation" className="flex-1 overflow-y-auto px-3 py-1 space-y-5">
          <div className="space-y-0.5">
            <p className="px-3 pb-1 text-[11px] font-medium text-[#9CA3AF]">
              Main menu
            </p>
            {renderNavGroup(GENERAL_NAV_ITEMS)}
          </div>

          <div className="space-y-0.5">
            <p className="px-3 pb-1 text-[11px] font-medium text-[#9CA3AF]">
              Accounting &amp; bills
            </p>
            {renderNavGroup(ACCOUNTING_NAV_ITEMS)}
          </div>

          <div className="space-y-0.5">
            <p className="px-3 pb-1 text-[11px] font-medium text-[#9CA3AF]">
              Settings &amp; tools
            </p>
            {renderNavGroup(TOOLS_NAV_ITEMS)}
            <button
              type="button"
              onClick={() => {
                setMobileMenuOpen(false);
                setQuickManualTab('item');
              }}
              className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-[13px] font-medium text-[#4B5563] hover:bg-[#EFEFF2] hover:text-[#111827] transition-colors"
            >
              <Plus className="w-4 h-4 text-[#6B7280] shrink-0" />
              <span className="truncate">Add Data Manually</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setMobileMenuOpen(false);
                setScanQrOpen(true);
              }}
              className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-[13px] font-medium text-[#4B5563] hover:bg-[#EFEFF2] hover:text-[#111827] transition-colors"
            >
              <QrCode className="w-4 h-4 text-[#6B7280] shrink-0" />
              <span className="truncate">Scan QR Directly</span>
            </button>
            <button
              type="button"
              data-testid="sidebar-sync-btn"
              onClick={() => {
                setMobileMenuOpen(false);
                setSyncModalOpen(true);
              }}
              className="w-full flex items-center justify-between gap-2 px-3 py-2 rounded-xl text-[13px] font-medium text-[#4B5563] hover:bg-[#EFEFF2] hover:text-[#111827] transition-colors"
            >
              <span className="flex items-center gap-2.5 min-w-0">
                <Cloud className="w-4 h-4 text-[#6B7280] shrink-0" />
                <span className="truncate">Multi-Device Sync</span>
              </span>
              {authUser && (
                <span className="text-[10px] font-semibold text-emerald-700 shrink-0">
                  Live
                </span>
              )}
            </button>
            <button
              type="button"
              data-testid="sidebar-stock-alerts-btn"
              onClick={() => {
                setMobileMenuOpen(false);
                setStockAlertsModalOpen(true);
              }}
              className="w-full flex items-center justify-between gap-2 px-3 py-2 rounded-xl text-[13px] font-medium text-[#4B5563] hover:bg-[#EFEFF2] hover:text-[#111827] transition-colors"
            >
              <span className="flex items-center gap-2.5 min-w-0">
                <Bell className="w-4 h-4 text-[#6B7280] shrink-0" />
                <span className="truncate">Stock Alerts</span>
              </span>
              {lowStockAlerts.length > 0 && (
                <span className="w-5 h-5 rounded-full bg-amber-600 text-white text-[10px] font-bold inline-flex items-center justify-center shrink-0 tabular-nums">
                  {lowStockAlerts.length}
                </span>
              )}
            </button>
          </div>
        </nav>

        {/* Bottom Account Footer (Exact match to Account avatar + name + role in reference screenshot) */}
        <div className="p-3 border-t border-[#EAECEF] space-y-2.5 bg-[#F7F7F8]">
          <p className="px-1 text-[11px] font-medium text-[#9CA3AF]">Account</p>
          <button
            type="button"
            onClick={() => setAuthModalOpen(true)}
            className="w-full flex items-center gap-2.5 p-1.5 rounded-xl hover:bg-[#EFEFF2] transition-colors text-left"
          >
            {billDesign.showLogo && billDesign.customLogoDataUrl ? (
              <img
                src={billDesign.customLogoDataUrl}
                alt={shopDisplayName}
                className="w-8 h-8 rounded-full object-contain bg-white border border-[#EAECEF] p-0.5 shrink-0"
              />
            ) : (
              <span className="w-8 h-8 rounded-full bg-[#111827] text-white text-xs font-bold flex items-center justify-center shrink-0">
                {shopInitials}
              </span>
            )}
            <div className="min-w-0 flex-1">
              <span className="text-[13px] font-semibold text-[#111827] block truncate leading-tight">
                {shopDisplayName}
              </span>
              <span className="text-[11px] text-[#6B7280] truncate block mt-0.5">
                {activePlanLabel} · {business.billingCycle}
              </span>
            </div>
          </button>
          <PWAInstallButton className="w-full justify-center !py-1.5 !text-[11px] !rounded-xl !bg-white hover:!bg-[#111827] !text-[#111827] hover:!text-white !border !border-[#E5E7EB]" />
        </div>
      </aside>

      {/* Main Rounded White Workspace Frame (Exact match to reference screenshot!) */}
      <div className="flex-1 min-w-0 lg:p-3 flex flex-col">
        <div className="flex-1 min-w-0 bg-white lg:rounded-[22px] lg:border lg:border-[#EAECEF] lg:shadow-[0_2px_10px_rgba(17,24,39,0.03)] flex flex-col overflow-hidden">
          {/* Top Breadcrumb Header Bar (Exact match to "Techerly > Students > Activity > [Avatar] Name" + clean icon buttons) */}
          <header className="sticky top-0 z-30 h-14 bg-white/95 backdrop-blur-sm border-b border-[#F0F1F4] px-4 sm:px-6 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2 min-w-0">
              <button
                type="button"
                onClick={() => setMobileMenuOpen(true)}
                aria-label="Open navigation menu"
                className="p-2 text-[#4B5563] hover:text-[#111827] rounded-xl border border-[#EAECEF] lg:hidden"
              >
                <Menu className="w-4 h-4" />
              </button>

              <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-xs sm:text-[13px] min-w-0">
                <button
                  type="button"
                  onClick={() => navigate('dashboard')}
                  className="hidden sm:inline text-[#9CA3AF] hover:text-[#111827] font-medium"
                >
                  Billora
                </button>
                <ChevronRight className="hidden sm:inline w-3.5 h-3.5 text-[#D1D5DB] shrink-0" />
                <span className="font-semibold text-[#111827] truncate">
                  {ROUTE_TITLES[route]}
                </span>
                <ChevronRight className="hidden md:inline w-3.5 h-3.5 text-[#D1D5DB] shrink-0" />
                <span className="hidden md:inline-flex items-center gap-1.5 text-[#374151] font-medium truncate">
                  <span className="w-5 h-5 rounded-full bg-[#111827] text-white text-[10px] font-bold inline-flex items-center justify-center shrink-0">
                    {shopInitials}
                  </span>
                  <span className="truncate max-w-[160px]">{shopDisplayName}</span>
                </span>
              </nav>
            </div>

            <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setGstVerifyModalOpen(true)}
                className={`hidden xl:inline-flex items-center gap-1.5 px-2.5 py-1.5 border rounded-xl text-xs font-medium transition-colors whitespace-nowrap ${
                  business.gstVerified
                    ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                    : 'border-[#EAECEF] bg-white text-[#4B5563] hover:bg-[#F7F7F8]'
                }`}
              >
                <ShieldCheck className="w-3.5 h-3.5" />
                {business.gstVerified ? 'GST Verified' : 'Verify GST'}
              </button>

              <button
                type="button"
                data-testid="header-add-data-btn"
                onClick={() => setQuickManualTab('item')}
                className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 border border-[#EAECEF] bg-[#F7F7F8] hover:bg-[#EFEFF2] text-[#111827] text-xs font-semibold rounded-xl transition-colors whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add Data</span>
              </button>

              <button
                type="button"
                data-testid="header-scan-qr-btn"
                onClick={() => {
                  setSyncModalOpen(false);
                  setStockAlertsModalOpen(false);
                  setScanQrOpen(true);
                }}
                className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 bg-[#111827] hover:bg-[#374151] text-white text-xs font-semibold rounded-xl transition-colors whitespace-nowrap"
              >
                <QrCode className="w-3.5 h-3.5" />
                <span>
                  <span className="hidden sm:inline">Scan </span>QR
                </span>
              </button>

              <button
                type="button"
                data-testid="header-make-bill-btn"
                onClick={() => navigate('pos')}
                className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 bg-[#5643E8] hover:bg-[#4C3CCE] text-white text-xs font-semibold rounded-xl transition-colors whitespace-nowrap"
              >
                <ScanBarcode className="w-3.5 h-3.5" />
                <span>
                  <span className="hidden sm:inline">Make My </span>Bill
                </span>
              </button>

              <button
                type="button"
                data-testid="header-sync-btn"
                onClick={() => {
                  setStockAlertsModalOpen(false);
                  setSyncModalOpen(true);
                }}
                aria-label="Multi-Device Cloud Sync"
                className={`hidden md:inline-flex w-8 h-8 rounded-full border items-center justify-center shrink-0 transition-colors ${
                  authUser && syncState === 'synced'
                    ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                    : syncState === 'offline'
                      ? 'border-amber-200 bg-amber-50 text-amber-700'
                      : 'border-[#EAECEF] bg-white hover:bg-[#F7F7F8] text-[#374151]'
                }`}
                title={
                  authUser
                    ? `Multi-Device Cloud Sync Active (${syncedDevices.length || 1} device)`
                    : 'Enable Multi-Device Cloud Sync'
                }
              >
                {syncState === 'offline' ? (
                  <CloudOff className="w-4 h-4" />
                ) : (
                  <Cloud className="w-4 h-4" />
                )}
              </button>

              <button
                type="button"
                data-testid="header-stock-alerts-btn"
                onClick={() => {
                  setSyncModalOpen(false);
                  setStockAlertsModalOpen(true);
                }}
                aria-label={`Stock alert notifications (${lowStockAlerts.length} low stock)`}
                className={`relative w-8 h-8 rounded-full border inline-flex items-center justify-center shrink-0 transition-colors ${
                  lowStockAlerts.length > 0
                    ? 'border-amber-300 bg-amber-50 text-amber-700 hover:bg-amber-100'
                    : 'border-[#EAECEF] bg-white hover:bg-[#F7F7F8] text-[#374151]'
                }`}
                title={
                  lowStockAlerts.length > 0
                    ? `${lowStockAlerts.length} low-stock alert(s) — click to manage Mobile & PC alerts`
                    : 'Mobile & PC Stock Alert Notifications'
                }
              >
                <Bell className="w-4 h-4" />
                {lowStockAlerts.length > 0 && (
                  <span className="absolute -top-1 -right-1 min-w-[16px] h-4 px-1 rounded-full bg-red-600 text-white text-[9px] font-bold inline-flex items-center justify-center tabular-nums">
                    {lowStockAlerts.length > 9 ? '9+' : lowStockAlerts.length}
                  </span>
                )}
              </button>

              <button
                type="button"
                data-testid="header-printer-btn"
                onClick={() => setPrinterModalOpen(true)}
                aria-label="Printer and Cash Drawer hardware settings"
                className={`hidden sm:inline-flex w-8 h-8 rounded-full border items-center justify-center shrink-0 transition-colors ${
                  connectedPrinter
                    ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                    : 'border-[#EAECEF] bg-white hover:bg-[#F7F7F8] text-[#374151]'
                }`}
                title={connectedPrinter ? `Printer: ${connectedPrinter.name}` : 'Connect Printer / Cash Drawer'}
              >
                <Printer className="w-4 h-4" />
              </button>

              <button
                type="button"
                onClick={() => setAuthModalOpen(true)}
                aria-label="Account and OTP settings"
                className="w-8 h-8 rounded-full border border-[#EAECEF] bg-white hover:bg-[#F7F7F8] text-[#374151] inline-flex items-center justify-center shrink-0 transition-colors"
                title={signedInLabel || 'Account / OTP'}
              >
                <UserCircle2 className="w-4 h-4" />
              </button>
            </div>
          </header>

          {/* Active Workspace View */}
          <main
            key={route}
            className="flex-1 p-4 sm:p-6 max-w-[1440px] w-full mx-auto billora-view-enter"
          >
          {route === 'dashboard' && (
            <DashboardView
              business={business}
              items={items}
              parties={parties}
              invoices={invoices}
              usage={usage}
              connectedScanner={connectedScanner}
              connectedPrinter={connectedPrinter}
              onOpenScannerConnect={() => setScannerModalOpen(true)}
              onOpenPrinterConnect={() => setPrinterModalOpen(true)}
              onOpenGstVerify={() => setGstVerifyModalOpen(true)}
              onNavigate={navigate}
              onOpenCreateInvoice={() => {
                setCreateInvoiceIntent(true);
                navigate('invoices');
              }}
              onOpenManualData={(tab) => setQuickManualTab(tab)}
              onOpenScanQr={() => setScanQrOpen(true)}
              onPreviewInvoice={(inv) => setPreviewInvoice(inv)}
              onOpenUpgrade={() => navigate('pricing')}
            />
          )}

          {route === 'pos' && (
            <BarcodePosView
              business={business}
              billDesign={billDesign}
              connectedPrinter={connectedPrinter}
              connectedScanner={connectedScanner}
              lastHardwareScan={lastHardwareScan}
              items={items}
              parties={parties}
              onCompletePosSale={(inv, lines) => handleCreateOrCompleteSale(inv, lines, true)}
              onQuickAddItem={handleAddItem}
              onOpenPrinterConnect={() => setPrinterModalOpen(true)}
              onOpenScannerConnect={() => setScannerModalOpen(true)}
              onOpenGstVerify={() => setGstVerifyModalOpen(true)}
              onBarcodeScanned={() => trackUsage('barcodesScanned', 1)}
            />
          )}

          {route === 'invoices' && (
            <InvoicesView
              business={business}
              billDesign={billDesign}
              items={items}
              parties={parties}
              invoices={invoices}
              initialCreateOpen={createInvoiceIntent}
              onCloseInitialCreate={() => setCreateInvoiceIntent(false)}
              onCreateInvoice={(inv, lines) => handleCreateOrCompleteSale(inv, lines, false)}
              onMarkPaid={handleMarkInvoicePaid}
              onPreviewInvoice={(inv) => setPreviewInvoice(inv)}
              onOpenGstVerify={() => setGstVerifyModalOpen(true)}
            />
          )}

          {route === 'inventory' && (
            <InventoryView
              business={business}
              items={items}
              stockLogs={stockLogs}
              connectedScanner={connectedScanner}
              lastHardwareScan={lastHardwareScan}
              onOpenScannerConnect={() => setScannerModalOpen(true)}
              onAddItem={handleAddItem}
              onEditItem={handleEditItem}
              onUpdateStock={handleUpdateStock}
              onDeleteItem={handleDeleteItem}
              onLabelPrinted={(copies) => trackUsage('labelsPrinted', copies)}
              onRequirePaidPlan={(planId, reason) =>
                setAutopayModal({ planId, cycle: 'yearly', reason })
              }
            />
          )}

          {route === 'parties' && (
            <PartiesView
              business={business}
              parties={parties}
              onAddParty={handleAddParty}
              onEditParty={handleEditParty}
              onDeleteParty={handleDeleteParty}
              onRecordPayment={handleRecordPartyPayment}
            />
          )}

          {route === 'reports' && (
            <ReportsView
              business={business}
              items={items}
              invoices={invoices}
              onRequirePaidPlan={(planId, reason) =>
                setAutopayModal({ planId, cycle: 'yearly', reason })
              }
            />
          )}

          {route === 'bill-designer' && (
            <BillDesignerView
              business={business}
              billDesign={billDesign}
              sampleInvoice={invoices[0]}
              onUpdateBusiness={(next) => {
                setBusiness(next);
                if (authUser) {
                  void saveUserProfileSetupToFirestore(authUser.uid, next).catch(() => undefined);
                }
                showToast('Saved shop profile & GST header.');
              }}
              onUpdateBillDesign={(next) => {
                setBillDesign(next);
                if (authUser) {
                  void saveWorkspaceSettingsToFirestore(authUser.uid, next).catch(() => undefined);
                }
                showToast('Saved custom bill template & QR settings.');
              }}
              onOpenPrinterConnect={() => setPrinterModalOpen(true)}
              onOpenGstVerify={() => setGstVerifyModalOpen(true)}
            />
          )}

          {route === 'billora-ai' && (
            <BilloraAiView
              business={business}
              items={items}
              parties={parties}
              invoices={invoices}
              onSummaryGenerated={() => trackUsage('aiSummariesRun', 1)}
            />
          )}

          {route === 'ecosystem' && (
            <EcosystemView
              business={business}
              onNavigate={navigate}
              onApplyIndustryEdition={handleApplyIndustryEdition}
              onRequirePaidPlan={(planId, reason) =>
                setAutopayModal({ planId, cycle: 'yearly', reason })
              }
            />
          )}

          {route === 'pricing' && (
            <PricingView
              business={business}
              onSelectPlanForPayment={(planId, cycle) => setAutopayModal({ planId, cycle })}
            />
          )}

          {route === 'contact' && <ContactUsView defaultShopName={business.businessName} />}

          {isLegalRoute && <LegalAndSitemapPage route={route} onNavigate={navigate} />}

          {route === 'not_found' && (
            <NotFoundPage attemptedPath={attemptedPath} onNavigate={navigate} />
          )}
        </main>

        {/* Clean Public Footer (Zero Admin Links) */}
        <footer className="bg-white border-t border-slate-200 px-6 py-4 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-500">
          <div className="flex items-center gap-2">
            <BilloraLogo size={20} />
            <span className="font-semibold text-slate-800">Billora</span>
            <span>· GST Billing, Barcode POS &amp; Shop Ecosystem</span>
          </div>
          <div className="flex flex-wrap items-center gap-4">
            <button
              type="button"
              onClick={() => navigate('contact')}
              className="font-semibold text-emerald-700 hover:underline"
            >
              Contact Us (WhatsApp 9265964077)
            </button>
            <button type="button" onClick={() => navigate('terms')} className="hover:text-[#1C92F1]">
              Terms
            </button>
            <button type="button" onClick={() => navigate('privacy')} className="hover:text-[#1C92F1]">
              Privacy
            </button>
            <button
              type="button"
              onClick={() => navigate('refund-policy')}
              className="hover:text-[#1C92F1]"
            >
              Refund Policy
            </button>
            <button type="button" onClick={() => navigate('cookies')} className="hover:text-[#1C92F1]">
              Cookies
            </button>
            <button type="button" onClick={() => navigate('sitemap')} className="hover:text-[#1C92F1]">
              Sitemap
            </button>
          </div>
          </footer>
        </div>
      </div>

      {/* Modals */}
      {previewInvoice && (
        <InvoicePreviewModal
          invoice={previewInvoice}
          business={business}
          billDesign={billDesign}
          customerPhone={previewCustomerPhone}
          connectedPrinter={connectedPrinter}
          onOpenPrinterConnect={() => setPrinterModalOpen(true)}
          onBillPrinted={() => trackUsage('billsPrinted', 1)}
          onClose={() => setPreviewInvoice(null)}
          onMarkPaid={handleMarkInvoicePaid}
        />
      )}

      {autopayModal && (
        <UpiAutopayModal
          planId={autopayModal.planId}
          initialCycle={autopayModal.cycle}
          reason={autopayModal.reason}
          business={business}
          onClose={() => setAutopayModal(null)}
          onNavigateLegal={(r) => {
            setAutopayModal(null);
            navigate(r);
          }}
          onSubmitPayment={handleSubmitAutopay}
        />
      )}

      {authModalOpen && (
        <AccountAuthModal
          authUser={authUser}
          localShopSession={localShopSession}
          onClose={() => setAuthModalOpen(false)}
          onGoogleLogin={handleGoogleSignIn}
          onSignOut={handleSignOut}
          onLocalAuthSuccess={(identifier, verifiedViaOtp) => {
            setLocalShopSession({ identifier, verifiedViaOtp });
            setAuthModalOpen(false);
            showToast(`Signed in as ${identifier}.`);
          }}
        />
      )}

      {printerModalOpen && (
        <PrinterConnectModal
          business={business}
          billDesign={billDesign}
          connectedPrinter={connectedPrinter}
          sampleInvoice={invoices[0]}
          onUpdateBillDesign={setBillDesign}
          onPrinterChange={setConnectedPrinter}
          onClose={() => setPrinterModalOpen(false)}
        />
      )}

      {scannerModalOpen && (
        <ScannerConnectModal
          connectedScanner={connectedScanner}
          onScannerChange={setConnectedScanner}
          onHardwareBarcodeReceived={handleHardwareBarcodeReceived}
          onOpenCameraScanner={() => {
            setScannerModalOpen(false);
            setScanQrOpen(true);
          }}
          onClose={() => setScannerModalOpen(false)}
        />
      )}

      {gstVerifyModalOpen && (
        <GstVerifyModal
          business={business}
          onVerified={({ gstin, stateLabel, legalName, source }) => {
            setBusiness((prev) => {
              const updated: BusinessProfile = {
                ...prev,
                gstin,
                stateCode: stateLabel,
                gstLegalName: legalName,
                gstVerified: true,
                gstVerificationSource: source,
                gstVerifiedAt: new Date().toISOString().slice(0, 10),
              };
              if (authUser) {
                void saveUserProfileSetupToFirestore(authUser.uid, updated).catch(() => undefined);
              }
              return updated;
            });
            setGstVerifyModalOpen(false);
            showToast(`GSTIN ${gstin} verified with Govt GST Portal! GST charges unlocked on all bills.`);
          }}
          onClose={() => setGstVerifyModalOpen(false)}
        />
      )}

      <MultiDeviceSyncModal
        isOpen={syncModalOpen}
        authUser={authUser}
        syncState={syncState}
        lastSyncedLabel={lastSyncedLabel}
        currentDevice={currentDevice}
        syncedDevices={syncedDevices}
        counts={{
          items: items.length,
          parties: parties.length,
          invoices: invoices.length,
        }}
        onClose={() => setSyncModalOpen(false)}
        onSignInGoogle={handleGoogleSignInQuiet}
        onSyncNow={handleSyncNowAndPushLocal}
        onRenameCurrentDevice={handleRenameCurrentDevice}
        onRemoveDevice={handleRemoveSyncedDevice}
      />

      <StockAlertsModal
        isOpen={stockAlertsModalOpen}
        alerts={lowStockAlerts}
        permission={notifPermission}
        prefs={stockAlertPrefs}
        onClose={() => setStockAlertsModalOpen(false)}
        onRequestPermission={handleRequestStockNotificationPermission}
        onUpdatePrefs={handleUpdateStockAlertPrefs}
        onSendTestNotification={handleSendTestStockNotification}
        onQuickRestock={(itemId, addQty) => {
          const target = items.find((i) => i.id === itemId);
          if (!target) return;
          handleUpdateStock(itemId, target.stockQty + addQty, 'Purchase In');
        }}
        onOpenInventory={() => navigate('inventory')}
      />

      <QuickManualDataModal
        isOpen={quickManualTab !== null}
        initialTab={quickManualTab || 'item'}
        business={business}
        parties={parties}
        invoiceCount={invoices.length}
        onClose={() => setQuickManualTab(null)}
        onAddItem={handleAddItem}
        onAddParty={handleAddParty}
        onCreateInvoice={(inv) => handleCreateOrCompleteSale(inv, [], false)}
      />

      <ScanQrModal
        isOpen={scanQrOpen}
        business={business}
        items={items}
        invoiceCount={invoices.length}
        onClose={() => setScanQrOpen(false)}
        onSendToPos={(code) => {
          setLastHardwareScan((prev) => ({ code, seq: (prev?.seq || 0) + 1 }));
          navigate('pos');
        }}
        onAddItem={handleAddItem}
        onAddParty={handleAddParty}
        onCreateInvoice={(inv) => handleCreateOrCompleteSale(inv, [], false)}
        onSetShopUpiId={handleSetShopUpiIdFromQr}
        onRestockItem={(itemId, nextQty) => handleUpdateStock(itemId, nextQty, 'Purchase In')}
        onBarcodeScanned={() => trackUsage('barcodesScanned', 1)}
      />

      {!cookieConsent && (
        <CookieConsentBanner
          onAccept={(level) => setCookieConsent(level)}
          onOpenCookiePolicy={() => navigate('cookies')}
        />
      )}

      {toast && (
        <div className="fixed top-16 right-5 z-50 bg-[#111827] text-white text-xs font-medium px-4 py-2.5 rounded-xl shadow-lg">
          {toast}
        </div>
      )}
    </div>
  );
}

export function App() {
  return (
    <ErrorBoundary>
      <BilloraAppInner />
    </ErrorBoundary>
  );
}

export default App;

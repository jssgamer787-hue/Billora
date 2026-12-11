import { initializeApp } from 'firebase/app';
import {
  GoogleAuthProvider,
  getAuth,
  getRedirectResult,
  signInWithPopup,
  signInWithRedirect,
  signOut,
  type User,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
  getFirestore,
  initializeFirestore,
  limit,
  onSnapshot,
  persistentLocalCache,
  persistentMultipleTabManager,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  type Firestore,
  type Unsubscribe,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import type {
  AutopayPayment,
  BillDesignSettings,
  BusinessProfile,
  InventoryItem,
  Invoice,
  Party,
  PaymentStatus,
  SyncedDevice,
} from '../types/borebill';
import { extractSyncableBillDesign, type LocalDeviceIdentity } from '../utils/syncUtils';

const app = initializeApp(firebaseConfig);

function createMultiDeviceFirestore(): Firestore {
  try {
    return initializeFirestore(
      app,
      {
        localCache: persistentLocalCache({
          tabManager: persistentMultipleTabManager(),
        }),
      },
      firebaseConfig.firestoreDatabaseId
    );
  } catch {
    return getFirestore(app, firebaseConfig.firestoreDatabaseId);
  }
}

export const db = createMultiDeviceFirestore();
export const auth = getAuth(app);
const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export async function testConnection(): Promise<void> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}

void testConnection();

function describeGoogleAuthError(err: unknown): Error {
  const code = (err as { code?: string } | null)?.code ?? '';
  switch (code) {
    case 'auth/unauthorized-domain':
      return new Error(
        `Google Sign-In is not enabled for ${window.location.hostname}. Add this domain under Firebase Console → Authentication → Settings → Authorized domains.`
      );
    case 'auth/operation-not-allowed':
      return new Error(
        'Google Sign-In is turned off for this project. Enable the Google provider in Firebase Console → Authentication → Sign-in method.'
      );
    case 'auth/popup-closed-by-user':
    case 'auth/cancelled-popup-request':
      return new Error('Google Sign-In cancelled.');
    case 'auth/network-request-failed':
      return new Error('Network error during Google Sign-In. Check your connection and try again.');
    default:
      return err instanceof Error ? err : new Error('Google Sign-In failed. Please try again.');
  }
}

/** Result of a Google sign-in attempt. `null` means the page is redirecting to Google. */
export async function signInWithGoogle(): Promise<User | null> {
  try {
    const result = await signInWithPopup(auth, googleProvider);
    return result.user;
  } catch (err) {
    const code = (err as { code?: string } | null)?.code ?? '';
    // Popups are often blocked on mobile browsers and installed PWAs — fall back to a full-page redirect.
    if (
      code === 'auth/popup-blocked' ||
      code === 'auth/operation-not-supported-in-this-environment' ||
      code === 'auth/web-storage-unsupported'
    ) {
      try {
        await signInWithRedirect(auth, googleProvider);
        return null;
      } catch (redirectErr) {
        throw describeGoogleAuthError(redirectErr);
      }
    }
    throw describeGoogleAuthError(err);
  }
}

/** Completes a redirect-based Google sign-in after returning to the app. */
export async function completeGoogleRedirectSignIn(): Promise<User | null> {
  try {
    const result = await getRedirectResult(auth);
    return result?.user ?? null;
  } catch (err) {
    throw describeGoogleAuthError(err);
  }
}

export async function signOutGoogle(): Promise<void> {
  await signOut(auth);
}

function mapBusinessProfileDoc(
  ownerId: string,
  data: Record<string, unknown>,
  fallback?: BusinessProfile
): BusinessProfile {
  return {
    ownerId,
    businessName: String(data.businessName || fallback?.businessName || ''),
    gstin: String(data.gstin || ''),
    gstVerified: Boolean(data.gstVerified),
    gstVerifiedAt: data.gstVerifiedAt ? String(data.gstVerifiedAt) : undefined,
    gstLegalName: data.gstLegalName ? String(data.gstLegalName) : undefined,
    gstVerificationSource:
      data.gstVerificationSource === 'govt_portal_live' ||
      data.gstVerificationSource === 'govt_portal_confirmed'
        ? data.gstVerificationSource
        : undefined,
    phone: String(data.phone || ''),
    email: String(data.email || fallback?.email || ''),
    address: String(data.address || ''),
    stateCode: String(data.stateCode || fallback?.stateCode || 'Maharashtra (27)'),
    activePlan: (data.activePlan as BusinessProfile['activePlan']) || 'trial',
    billingCycle: (data.billingCycle as BusinessProfile['billingCycle']) || 'yearly',
    autopayStatus: (data.autopayStatus as BusinessProfile['autopayStatus']) || 'inactive',
    accessSuspended: Boolean(data.accessSuspended),
    suspendedReason: data.suspendedReason ? String(data.suspendedReason) : undefined,
    suspendedAt: data.suspendedAt ? String(data.suspendedAt) : undefined,
    nextDebitDate: data.nextDebitDate ? String(data.nextDebitDate) : undefined,
    lastBillingDate: data.lastBillingDate ? String(data.lastBillingDate) : undefined,
    autoDebitEnabled: data.autoDebitEnabled !== false,
    billingOverdue: Boolean(data.billingOverdue),
    payerUpiId: data.payerUpiId ? String(data.payerUpiId) : undefined,
    accountSetupCompleted: Boolean(data.accountSetupCompleted),
    industryEdition: String(data.industryEdition || 'kirana-supermarket'),
  };
}

function mapItemDoc(uid: string, id: string, x: Record<string, unknown>): InventoryItem {
  return {
    id,
    ownerId: uid,
    name: String(x.name || ''),
    sku: String(x.sku || ''),
    barcode: String(x.barcode || ''),
    qrCode: x.qrCode ? String(x.qrCode) : undefined,
    hsnCode: String(x.hsnCode || ''),
    category: String(x.category || 'General'),
    unit: String(x.unit || 'PCS'),
    salePrice: Number(x.salePrice || 0),
    purchasePrice: Number(x.purchasePrice || 0),
    mrp: Number(x.mrp || 0),
    gstRate: Number(x.gstRate || 0),
    stockQty: Number(x.stockQty || 0),
    lowStockAlert: Number(x.lowStockAlert || 5),
    batchNo: x.batchNo ? String(x.batchNo) : undefined,
    expiryDate: x.expiryDate ? String(x.expiryDate) : undefined,
  };
}

function mapPartyDoc(uid: string, id: string, x: Record<string, unknown>): Party {
  return {
    id,
    ownerId: uid,
    name: String(x.name || ''),
    type: x.type === 'supplier' ? 'supplier' : 'customer',
    phone: String(x.phone || ''),
    gstin: String(x.gstin || ''),
    address: String(x.address || ''),
    stateCode: String(x.stateCode || 'Maharashtra (27)'),
    balance: Number(x.balance || 0),
  };
}

function mapInvoiceDoc(uid: string, id: string, x: Record<string, unknown>): Invoice {
  return {
    id,
    ownerId: uid,
    invoiceNumber: String(x.invoiceNumber || ''),
    invoiceType: (x.invoiceType as Invoice['invoiceType']) || 'tax_invoice',
    partyId: String(x.partyId || ''),
    partyName: String(x.partyName || ''),
    partyGstin: String(x.partyGstin || ''),
    placeOfSupply: String(x.placeOfSupply || 'Maharashtra (27)'),
    isInterState: Boolean(x.isInterState),
    date: String(x.date || ''),
    status: (x.status as Invoice['status']) || 'paid',
    paymentMode: (x.paymentMode as Invoice['paymentMode']) || 'cash',
    items: Array.isArray(x.items) ? (x.items as Invoice['items']) : [],
    subtotal: Number(x.subtotal || 0),
    totalTax: Number(x.totalTax || 0),
    cgst: Number(x.cgst || 0),
    sgst: Number(x.sgst || 0),
    igst: Number(x.igst || 0),
    discount: Number(x.discount || 0),
    roundOff: Number(x.roundOff || 0),
    grandTotal: Number(x.grandTotal || 0),
    paidAmount: Number(x.paidAmount || 0),
    balanceDue: Number(x.balanceDue || 0),
    notes: x.notes ? String(x.notes) : undefined,
  };
}

function mapPaymentDoc(id: string, x: Record<string, unknown>, fallbackUid = ''): AutopayPayment {
  const createdAtRaw = x.createdAt as { toDate?: () => Date } | undefined;
  return {
    id,
    ownerId: String(x.ownerId || fallbackUid),
    businessName: String(x.businessName || ''),
    customerEmail: String(x.customerEmail || ''),
    planId: (x.planId as AutopayPayment['planId']) || 'starter',
    billingCycle: (x.billingCycle as AutopayPayment['billingCycle']) || 'monthly',
    amount: Number(x.amount || 0),
    merchantUpiId: '9265964077@junio',
    payerUpiId: String(x.payerUpiId || ''),
    utrNumber: String(x.utrNumber || ''),
    mandateId: String(x.mandateId || ''),
    status: (x.status as AutopayPayment['status']) || 'pending',
    nextDebitDate: String(x.nextDebitDate || ''),
    adminNote: x.adminNote ? String(x.adminNote) : undefined,
    createdAt: createdAtRaw?.toDate ? createdAtRaw.toDate().toISOString().slice(0, 10) : '',
  };
}

export async function ensureUserProfile(
  user: User,
  fallbackProfile: BusinessProfile
): Promise<BusinessProfile> {
  const path = `users/${user.uid}`;
  const ref = doc(db, 'users', user.uid);
  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      return mapBusinessProfileDoc(user.uid, snap.data() as Record<string, unknown>, {
        ...fallbackProfile,
        email: user.email || fallbackProfile.email,
      });
    }

    const payload = {
      ownerId: user.uid,
      businessName: (fallbackProfile.businessName || user.displayName || 'New Shop').slice(0, 120),
      gstin: (fallbackProfile.gstin || '').slice(0, 20),
      phone: (fallbackProfile.phone || '').slice(0, 24),
      email: (user.email || fallbackProfile.email || '').slice(0, 120),
      address: (fallbackProfile.address || '').slice(0, 240),
      stateCode: fallbackProfile.stateCode.slice(0, 40),
      activePlan: 'trial' as const,
      billingCycle: fallbackProfile.billingCycle,
      autopayStatus: 'inactive' as const,
      accountSetupCompleted: false,
      industryEdition: fallbackProfile.industryEdition.slice(0, 60),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    await setDoc(ref, payload);
    return {
      ...fallbackProfile,
      ownerId: user.uid,
      businessName: fallbackProfile.businessName || payload.businessName,
      email: payload.email,
      activePlan: 'trial',
      autopayStatus: 'inactive',
      accountSetupCompleted: false,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

/**
 * Real-Time Multi-Device Sync Subscriptions for an authenticated shop owner.
 * Automatically updates Phone, Tablet & Counter PC within milliseconds whenever
 * any device adds stock, scans a QR product, updates Khata, creates a bill,
 * or receives Admin plan approval/suspension.
 */
export function subscribeToMultiDeviceWorkspace(
  uid: string,
  callbacks: {
    onProfile: (profile: BusinessProfile) => void;
    onItems: (items: InventoryItem[]) => void;
    onParties: (parties: Party[]) => void;
    onInvoices: (invoices: Invoice[]) => void;
    onPayments: (payments: AutopayPayment[]) => void;
    onDevices: (devices: SyncedDevice[]) => void;
    onSettings: (settings: Partial<BillDesignSettings>) => void;
    onSyncedTick?: () => void;
    onSyncError?: (message: string) => void;
  }
): Unsubscribe {
  const unsubscribers: Unsubscribe[] = [];

  const wrapErr = (op: OperationType, path: string) => (err: unknown) => {
    try {
      handleFirestoreError(err, op, path);
    } catch (wrapped) {
      callbacks.onSyncError?.(wrapped instanceof Error ? wrapped.message : String(err));
    }
  };

  unsubscribers.push(
    onSnapshot(
      doc(db, 'users', uid),
      (snap) => {
        if (snap.exists()) {
          callbacks.onProfile(mapBusinessProfileDoc(uid, snap.data() as Record<string, unknown>));
          callbacks.onSyncedTick?.();
        }
      },
      wrapErr(OperationType.GET, `users/${uid}`)
    )
  );

  unsubscribers.push(
    onSnapshot(
      query(collection(db, 'users', uid, 'items'), where('ownerId', '==', uid), limit(150)),
      (snap) => {
        callbacks.onItems(
          snap.docs.map((d) => mapItemDoc(uid, d.id, d.data() as Record<string, unknown>))
        );
        callbacks.onSyncedTick?.();
      },
      wrapErr(OperationType.LIST, `users/${uid}/items`)
    )
  );

  unsubscribers.push(
    onSnapshot(
      query(collection(db, 'users', uid, 'parties'), where('ownerId', '==', uid), limit(150)),
      (snap) => {
        callbacks.onParties(
          snap.docs.map((d) => mapPartyDoc(uid, d.id, d.data() as Record<string, unknown>))
        );
        callbacks.onSyncedTick?.();
      },
      wrapErr(OperationType.LIST, `users/${uid}/parties`)
    )
  );

  unsubscribers.push(
    onSnapshot(
      query(collection(db, 'users', uid, 'invoices'), where('ownerId', '==', uid), limit(150)),
      (snap) => {
        const list = snap.docs
          .map((d) => mapInvoiceDoc(uid, d.id, d.data() as Record<string, unknown>))
          .sort((a, b) => (b.date || '').localeCompare(a.date || ''));
        callbacks.onInvoices(list);
        callbacks.onSyncedTick?.();
      },
      wrapErr(OperationType.LIST, `users/${uid}/invoices`)
    )
  );

  unsubscribers.push(
    onSnapshot(
      query(collection(db, 'payments'), where('ownerId', '==', uid), limit(50)),
      (snap) => {
        callbacks.onPayments(
          snap.docs.map((d) => mapPaymentDoc(d.id, d.data() as Record<string, unknown>, uid))
        );
        callbacks.onSyncedTick?.();
      },
      wrapErr(OperationType.LIST, 'payments')
    )
  );

  unsubscribers.push(
    onSnapshot(
      query(collection(db, 'users', uid, 'devices'), where('ownerId', '==', uid), limit(20)),
      (snap) => {
        const list: SyncedDevice[] = snap.docs.map((d) => {
          const x = d.data() as Record<string, unknown>;
          const lastSyncedRaw = x.lastSyncedAt as { toDate?: () => Date } | undefined;
          return {
            id: d.id,
            ownerId: uid,
            deviceName: String(x.deviceName || 'Billora Device'),
            deviceType:
              x.deviceType === 'mobile' || x.deviceType === 'tablet' ? x.deviceType : 'desktop',
            platform: String(x.platform || 'Web'),
            browser: String(x.browser || 'Browser'),
            lastSyncedAt: lastSyncedRaw?.toDate
              ? lastSyncedRaw.toDate().toISOString()
              : new Date().toISOString(),
          };
        });
        callbacks.onDevices(list);
        callbacks.onSyncedTick?.();
      },
      wrapErr(OperationType.LIST, `users/${uid}/devices`)
    )
  );

  unsubscribers.push(
    onSnapshot(
      doc(db, 'users', uid, 'settings', 'workspace'),
      (snap) => {
        if (!snap.exists()) return;
        const x = snap.data() as Record<string, unknown>;
        callbacks.onSettings({
          templateStyle: x.templateStyle as BillDesignSettings['templateStyle'],
          accentColor: String(x.accentColor || '#4C3CCE'),
          qrMode: x.qrMode as BillDesignSettings['qrMode'],
          showLogo: Boolean(x.showLogo),
          showHsnColumn: Boolean(x.showHsnColumn),
          showGstSummary: Boolean(x.showGstSummary),
          showSignatureBox: Boolean(x.showSignatureBox),
          showShopUpiQr: Boolean(x.showShopUpiQr),
          shopUpiId: String(x.shopUpiId || ''),
          signatoryName: String(x.signatoryName || ''),
          termsText: String(x.termsText || ''),
          defaultPrintFormat:
            x.defaultPrintFormat === 'thermal' ? 'thermal' : 'a4',
          thermalPaperWidth:
            x.thermalPaperWidth === '58mm' ? '58mm' : '80mm',
          autoPrintPos: Boolean(x.autoPrintPos),
        });
      },
      wrapErr(OperationType.GET, `users/${uid}/settings/workspace`)
    )
  );

  return () => {
    unsubscribers.forEach((unsub) => {
      try {
        unsub();
      } catch {
        // ignore cleanup errors
      }
    });
  };
}

/**
 * Real-time Admin Monitor subscription so new shopkeeper UPI mandates and accounts
 * stream live into the Admin Dashboard across devices.
 */
export function subscribeToAdminMonitor(callbacks: {
  onPayments: (payments: AutopayPayment[]) => void;
  onTenants: (tenants: BusinessProfile[]) => void;
  onError?: (message: string) => void;
}): Unsubscribe {
  const wrapErr = (path: string) => (err: unknown) => {
    try {
      handleFirestoreError(err, OperationType.LIST, path);
    } catch (wrapped) {
      callbacks.onError?.(wrapped instanceof Error ? wrapped.message : String(err));
    }
  };

  const unsubPayments = onSnapshot(
    query(collection(db, 'payments'), limit(100)),
    (snap) => {
      callbacks.onPayments(
        snap.docs.map((d) => mapPaymentDoc(d.id, d.data() as Record<string, unknown>))
      );
    },
    wrapErr('payments')
  );

  const unsubUsers = onSnapshot(
    query(collection(db, 'users'), limit(100)),
    (snap) => {
      callbacks.onTenants(
        snap.docs.map((d) => mapBusinessProfileDoc(d.id, d.data() as Record<string, unknown>))
      );
    },
    wrapErr('users')
  );

  return () => {
    unsubPayments();
    unsubUsers();
  };
}

export async function registerOrHeartbeatDevice(
  uid: string,
  device: LocalDeviceIdentity
): Promise<void> {
  const path = `users/${uid}/devices/${device.deviceId}`;
  const ref = doc(db, 'users', uid, 'devices', device.deviceId);
  try {
    const existingSnap = await getDoc(ref);
    if (existingSnap.exists()) {
      await updateDoc(ref, {
        deviceName: device.deviceName.slice(0, 80),
        deviceType: device.deviceType,
        platform: device.platform.slice(0, 48),
        browser: device.browser.slice(0, 48),
        lastSyncedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        ownerId: uid,
        deviceName: device.deviceName.slice(0, 80),
        deviceType: device.deviceType,
        platform: device.platform.slice(0, 48),
        browser: device.browser.slice(0, 48),
        lastSyncedAt: serverTimestamp(),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function removeDeviceInFirestore(uid: string, deviceId: string): Promise<void> {
  const path = `users/${uid}/devices/${deviceId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'devices', deviceId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function saveWorkspaceSettingsToFirestore(
  uid: string,
  design: BillDesignSettings
): Promise<void> {
  const path = `users/${uid}/settings/workspace`;
  const ref = doc(db, 'users', uid, 'settings', 'workspace');
  const clean = extractSyncableBillDesign(design);
  try {
    const existingSnap = await getDoc(ref);
    if (existingSnap.exists()) {
      await updateDoc(ref, {
        ...clean,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        ownerId: uid,
        ...clean,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function loadUserWorkspace(uid: string): Promise<{
  items: InventoryItem[];
  parties: Party[];
  invoices: Invoice[];
  payments: AutopayPayment[];
}> {
  try {
    const itemsQ = query(
      collection(db, 'users', uid, 'items'),
      where('ownerId', '==', uid),
      limit(150)
    );
    const partiesQ = query(
      collection(db, 'users', uid, 'parties'),
      where('ownerId', '==', uid),
      limit(150)
    );
    const invoicesQ = query(
      collection(db, 'users', uid, 'invoices'),
      where('ownerId', '==', uid),
      limit(150)
    );
    const paymentsQ = query(
      collection(db, 'payments'),
      where('ownerId', '==', uid),
      limit(50)
    );

    const [itemsSnap, partiesSnap, invoicesSnap, paymentsSnap] = await Promise.all([
      getDocs(itemsQ),
      getDocs(partiesQ),
      getDocs(invoicesQ),
      getDocs(paymentsQ),
    ]);

    return {
      items: itemsSnap.docs.map((d) => mapItemDoc(uid, d.id, d.data() as Record<string, unknown>)),
      parties: partiesSnap.docs.map((d) =>
        mapPartyDoc(uid, d.id, d.data() as Record<string, unknown>)
      ),
      invoices: invoicesSnap.docs.map((d) =>
        mapInvoiceDoc(uid, d.id, d.data() as Record<string, unknown>)
      ),
      payments: paymentsSnap.docs.map((d) =>
        mapPaymentDoc(d.id, d.data() as Record<string, unknown>, uid)
      ),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, `users/${uid}`);
  }
}

export async function saveItemToFirestore(
  uid: string,
  item: InventoryItem,
  isNew: boolean
): Promise<void> {
  const path = `users/${uid}/items/${item.id}`;
  const ref = doc(db, 'users', uid, 'items', item.id);
  const commonFields = {
    name: item.name.slice(0, 140),
    sku: item.sku.slice(0, 40),
    barcode: item.barcode.slice(0, 32),
    ...(item.qrCode ? { qrCode: item.qrCode.slice(0, 240) } : {}),
    hsnCode: (item.hsnCode || '').slice(0, 16),
    category: item.category.slice(0, 60),
    unit: item.unit.slice(0, 16),
    salePrice: Number(item.salePrice),
    purchasePrice: Number(item.purchasePrice),
    mrp: Number(item.mrp),
    gstRate: Number(item.gstRate),
    stockQty: Number(item.stockQty),
    lowStockAlert: Number(item.lowStockAlert),
    ...(item.batchNo ? { batchNo: item.batchNo.slice(0, 40) } : {}),
    ...(item.expiryDate ? { expiryDate: item.expiryDate.slice(0, 24) } : {}),
  };
  try {
    if (isNew) {
      await setDoc(ref, {
        ownerId: uid,
        ...commonFields,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        ...commonFields,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, isNew ? OperationType.CREATE : OperationType.UPDATE, path);
  }
}

export async function updateItemStockInFirestore(
  uid: string,
  itemId: string,
  stockQty: number
): Promise<void> {
  const path = `users/${uid}/items/${itemId}`;
  try {
    await updateDoc(doc(db, 'users', uid, 'items', itemId), {
      stockQty: Number(stockQty),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteItemInFirestore(uid: string, itemId: string): Promise<void> {
  const path = `users/${uid}/items/${itemId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'items', itemId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function savePartyToFirestore(
  uid: string,
  party: Party,
  isNew: boolean
): Promise<void> {
  const path = `users/${uid}/parties/${party.id}`;
  const ref = doc(db, 'users', uid, 'parties', party.id);
  const commonFields = {
    name: party.name.slice(0, 120),
    type: party.type,
    phone: (party.phone || '').slice(0, 24),
    gstin: (party.gstin || '').slice(0, 20),
    address: (party.address || '').slice(0, 240),
    stateCode: party.stateCode.slice(0, 40),
    balance: Number(party.balance),
  };
  try {
    if (isNew) {
      await setDoc(ref, {
        ownerId: uid,
        ...commonFields,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        ...commonFields,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, isNew ? OperationType.CREATE : OperationType.UPDATE, path);
  }
}

export async function deletePartyInFirestore(uid: string, partyId: string): Promise<void> {
  const path = `users/${uid}/parties/${partyId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'parties', partyId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function saveInvoiceToFirestore(uid: string, invoice: Invoice): Promise<void> {
  const path = `users/${uid}/invoices/${invoice.id}`;
  try {
    await setDoc(doc(db, 'users', uid, 'invoices', invoice.id), {
      ownerId: uid,
      invoiceNumber: invoice.invoiceNumber.slice(0, 40),
      invoiceType: invoice.invoiceType,
      partyId: invoice.partyId.slice(0, 128),
      partyName: invoice.partyName.slice(0, 120),
      partyGstin: (invoice.partyGstin || '').slice(0, 20),
      placeOfSupply: invoice.placeOfSupply.slice(0, 40),
      isInterState: Boolean(invoice.isInterState),
      date: invoice.date.slice(0, 20),
      status: invoice.status,
      paymentMode: invoice.paymentMode,
      items: invoice.items.slice(0, 50),
      subtotal: Number(invoice.subtotal),
      totalTax: Number(invoice.totalTax),
      cgst: Number(invoice.cgst),
      sgst: Number(invoice.sgst),
      igst: Number(invoice.igst),
      discount: Number(invoice.discount),
      roundOff: Number(invoice.roundOff),
      grandTotal: Number(invoice.grandTotal),
      paidAmount: Number(invoice.paidAmount),
      balanceDue: Number(invoice.balanceDue),
      ...(invoice.notes ? { notes: invoice.notes.slice(0, 300) } : {}),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function settleInvoiceInFirestore(
  uid: string,
  invoiceId: string,
  grandTotal: number,
  paymentMode: Invoice['paymentMode']
): Promise<void> {
  const path = `users/${uid}/invoices/${invoiceId}`;
  try {
    await updateDoc(doc(db, 'users', uid, 'invoices', invoiceId), {
      status: 'paid',
      paidAmount: Number(grandTotal),
      balanceDue: 0,
      paymentMode,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

/**
 * Pushes any locally created offline items, parties, invoices, and bill settings
 * to Firestore so all other devices receive them immediately.
 */
export async function pushLocalWorkspaceToCloud(
  uid: string,
  local: {
    business: BusinessProfile;
    billDesign: BillDesignSettings;
    items: InventoryItem[];
    parties: Party[];
    invoices: Invoice[];
  }
): Promise<{ uploadedItems: number; uploadedParties: number; uploadedInvoices: number }> {
  const cloud = await loadUserWorkspace(uid);
  const cloudItemIds = new Set(cloud.items.map((i) => i.id));
  const cloudPartyIds = new Set(cloud.parties.map((p) => p.id));
  const cloudInvoiceIds = new Set(cloud.invoices.map((inv) => inv.id));

  let uploadedItems = 0;
  let uploadedParties = 0;
  let uploadedInvoices = 0;

  for (const item of local.items.slice(0, 100)) {
    if (!cloudItemIds.has(item.id)) {
      await saveItemToFirestore(uid, { ...item, ownerId: uid }, true);
      uploadedItems += 1;
    }
  }
  for (const party of local.parties.slice(0, 100)) {
    if (!cloudPartyIds.has(party.id)) {
      await savePartyToFirestore(uid, { ...party, ownerId: uid }, true);
      uploadedParties += 1;
    }
  }
  for (const inv of local.invoices.slice(0, 100)) {
    if (!cloudInvoiceIds.has(inv.id) && inv.items.length > 0) {
      await saveInvoiceToFirestore(uid, { ...inv, ownerId: uid });
      uploadedInvoices += 1;
    }
  }

  await saveUserProfileSetupToFirestore(uid, local.business);
  await saveWorkspaceSettingsToFirestore(uid, local.billDesign);

  return { uploadedItems, uploadedParties, uploadedInvoices };
}

export async function submitAutopayToFirestore(
  uid: string,
  payment: AutopayPayment
): Promise<void> {
  const paymentPath = `payments/${payment.id}`;
  const userPath = `users/${uid}`;
  try {
    await setDoc(doc(db, 'payments', payment.id), {
      ownerId: uid,
      businessName: payment.businessName.slice(0, 120),
      customerEmail: payment.customerEmail.slice(0, 120),
      planId: payment.planId,
      billingCycle: payment.billingCycle,
      amount: Number(payment.amount),
      merchantUpiId: '9265964077@junio',
      payerUpiId: payment.payerUpiId.slice(0, 80),
      utrNumber: payment.utrNumber.slice(0, 24),
      mandateId: payment.mandateId.slice(0, 40),
      status: 'pending',
      nextDebitDate: payment.nextDebitDate.slice(0, 24),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await updateDoc(doc(db, 'users', uid), {
      activePlan: payment.planId,
      billingCycle: payment.billingCycle,
      autopayStatus: 'pending',
      payerUpiId: payment.payerUpiId.slice(0, 80),
      nextDebitDate: payment.nextDebitDate.slice(0, 24),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `${paymentPath} / ${userPath}`);
  }
}

export async function loadAdminMonitorData(): Promise<{
  payments: AutopayPayment[];
  tenants: BusinessProfile[];
}> {
  try {
    const [paySnap, userSnap] = await Promise.all([
      getDocs(query(collection(db, 'payments'), limit(100))),
      getDocs(query(collection(db, 'users'), limit(100))),
    ]);

    return {
      payments: paySnap.docs.map((d) => mapPaymentDoc(d.id, d.data() as Record<string, unknown>)),
      tenants: userSnap.docs.map((d) =>
        mapBusinessProfileDoc(d.id, d.data() as Record<string, unknown>)
      ),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'payments / users');
  }
}

export async function adminUpdatePaymentStatusInFirestore(
  payment: AutopayPayment,
  status: PaymentStatus,
  adminNote: string
): Promise<void> {
  const path = `payments/${payment.id}`;
  try {
    await updateDoc(doc(db, 'payments', payment.id), {
      status,
      adminNote: adminNote.slice(0, 240),
      updatedAt: serverTimestamp(),
    });
    const autopayStatus =
      status === 'verified'
        ? 'active'
        : status === 'revoked' || status === 'refunded'
          ? 'paused'
          : 'pending';
    await updateDoc(doc(db, 'users', payment.ownerId), {
      activePlan: payment.planId,
      billingCycle: payment.billingCycle,
      autopayStatus,
      ...(status === 'verified'
        ? { accessSuspended: false, billingOverdue: false, nextDebitDate: payment.nextDebitDate }
        : {}),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function adminSetTenantSuspensionInFirestore(
  ownerId: string,
  suspended: boolean,
  reason: string
): Promise<void> {
  const path = `users/${ownerId}`;
  try {
    await updateDoc(doc(db, 'users', ownerId), {
      accessSuspended: suspended,
      suspendedReason: suspended ? reason.slice(0, 240) : '',
      suspendedAt: suspended ? new Date().toISOString().slice(0, 19) : '',
      ...(suspended
        ? { autopayStatus: 'paused', billingOverdue: true }
        : { autopayStatus: 'active', billingOverdue: false }),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function adminRecordRecurringDeductionInFirestore(
  tenant: BusinessProfile,
  payment: AutopayPayment
): Promise<void> {
  const path = `payments/${payment.id}`;
  try {
    await setDoc(doc(db, 'payments', payment.id), {
      ownerId: tenant.ownerId,
      businessName: payment.businessName.slice(0, 120),
      customerEmail: payment.customerEmail.slice(0, 120),
      planId: payment.planId,
      billingCycle: payment.billingCycle,
      amount: Number(payment.amount),
      merchantUpiId: '9265964077@junio',
      payerUpiId: payment.payerUpiId.slice(0, 80),
      utrNumber: payment.utrNumber.slice(0, 24),
      mandateId: payment.mandateId.slice(0, 40),
      status: 'verified',
      nextDebitDate: payment.nextDebitDate.slice(0, 24),
      adminNote: (payment.adminNote || 'Monthly auto-debit').slice(0, 240),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await updateDoc(doc(db, 'users', tenant.ownerId), {
      autopayStatus: 'active',
      accessSuspended: false,
      billingOverdue: false,
      autoDebitEnabled: true,
      lastBillingDate: payment.createdAt.slice(0, 24),
      nextDebitDate: payment.nextDebitDate.slice(0, 24),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function saveUserProfileSetupToFirestore(
  uid: string,
  profile: BusinessProfile
): Promise<void> {
  const path = `users/${uid}`;
  try {
    await updateDoc(doc(db, 'users', uid), {
      businessName: (profile.businessName || 'My Shop').slice(0, 120),
      gstin: (profile.gstin || '').slice(0, 20),
      ...(typeof profile.gstVerified === 'boolean' ? { gstVerified: profile.gstVerified } : {}),
      ...(profile.gstVerifiedAt ? { gstVerifiedAt: profile.gstVerifiedAt.slice(0, 32) } : {}),
      ...(profile.gstLegalName ? { gstLegalName: profile.gstLegalName.slice(0, 140) } : {}),
      ...(profile.gstVerificationSource
        ? { gstVerificationSource: profile.gstVerificationSource }
        : {}),
      phone: (profile.phone || '').slice(0, 24),
      email: (profile.email || '').slice(0, 120),
      address: (profile.address || '').slice(0, 240),
      stateCode: (profile.stateCode || 'Maharashtra (27)').slice(0, 40),
      accountSetupCompleted: Boolean(profile.accountSetupCompleted),
      industryEdition: (profile.industryEdition || 'kirana-supermarket').slice(0, 60),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

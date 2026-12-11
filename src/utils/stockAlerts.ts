import type { InventoryItem } from '../types/borebill';

export interface LowStockAlertItem {
  item: InventoryItem;
  severity: 'out' | 'low';
  deficit: number;
}

export interface StockAlertPrefs {
  osAlertsEnabled: boolean;
  soundEnabled: boolean;
}

const PREFS_STORAGE_KEY = 'billora_stock_alert_prefs_v1';

export function loadStockAlertPrefs(): StockAlertPrefs {
  try {
    const raw = localStorage.getItem(PREFS_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<StockAlertPrefs>;
      return {
        osAlertsEnabled: parsed.osAlertsEnabled !== false,
        soundEnabled: parsed.soundEnabled !== false,
      };
    }
  } catch {
    // ignore storage errors
  }
  return { osAlertsEnabled: true, soundEnabled: true };
}

export function saveStockAlertPrefs(prefs: StockAlertPrefs): void {
  try {
    localStorage.setItem(PREFS_STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    // ignore
  }
}

export function findLowStockItems(items: InventoryItem[]): LowStockAlertItem[] {
  return items
    .filter((item) => item.stockQty <= item.lowStockAlert)
    .map((item): LowStockAlertItem => ({
      item,
      severity: item.stockQty <= 0 ? 'out' : 'low',
      deficit: Math.max(1, item.lowStockAlert - item.stockQty + 1),
    }))
    .sort((a, b) => {
      if (a.severity !== b.severity) return a.severity === 'out' ? -1 : 1;
      return a.item.stockQty - b.item.stockQty;
    });
}

/**
 * Returns items that freshly transitioned into (or worsened within) low-stock territory
 * between two inventory snapshots—ideal for live POS deductions and multi-device cloud updates.
 */
export function detectNewlyTriggeredLowStock(
  prevItems: InventoryItem[],
  nextItems: InventoryItem[]
): LowStockAlertItem[] {
  const prevMap = new Map(prevItems.map((i) => [i.id, i]));
  const triggered: LowStockAlertItem[] = [];

  for (const next of nextItems) {
    if (next.stockQty > next.lowStockAlert) continue;
    const prev = prevMap.get(next.id);
    const crossedThreshold = !prev || prev.stockQty > prev.lowStockAlert;
    const droppedFurther = prev ? next.stockQty < prev.stockQty : false;

    if (crossedThreshold || droppedFurther) {
      triggered.push({
        item: next,
        severity: next.stockQty <= 0 ? 'out' : 'low',
        deficit: Math.max(1, next.lowStockAlert - next.stockQty + 1),
      });
    }
  }

  return triggered.sort((a, b) => a.item.stockQty - b.item.stockQty);
}

export function buildLowStockNotificationCopy(
  alerts: LowStockAlertItem[],
  shopName = 'Billora'
): { title: string; body: string } {
  if (alerts.length === 0) {
    return {
      title: `${shopName} Stock Healthy`,
      body: 'All inventory items are currently above their minimum stock alert levels.',
    };
  }

  const outCount = alerts.filter((a) => a.severity === 'out').length;
  const title =
    alerts.length === 1
      ? alerts[0].severity === 'out'
        ? `Out of Stock: ${alerts[0].item.name}`
        : `Low Stock Alert: ${alerts[0].item.name}`
      : outCount > 0
        ? `Stock Alert: ${outCount} out of stock, ${alerts.length} low`
        : `Low Stock Alert: ${alerts.length} items need restocking`;

  const preview = alerts
    .slice(0, 3)
    .map((a) =>
      a.severity === 'out'
        ? `${a.item.name} (0 ${a.item.unit})`
        : `${a.item.name} (${a.item.stockQty} ${a.item.unit} left)`
    )
    .join(', ');

  const extra = alerts.length > 3 ? ` +${alerts.length - 3} more` : '';
  return {
    title,
    body: `${preview}${extra}. Tap to open Billora and restock.`,
  };
}

export type BrowserNotificationPermission = NotificationPermission | 'unsupported';

export function getBrowserNotificationPermission(): BrowserNotificationPermission {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  return Notification.permission;
}

export async function requestStockNotificationPermission(): Promise<BrowserNotificationPermission> {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  if (Notification.permission === 'granted') return 'granted';
  try {
    return await Notification.requestPermission();
  } catch {
    return Notification.permission;
  }
}

export function playStockAlertChime(): void {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;
    const notes = [880, 1174.66];
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, now + idx * 0.11);
      gain.gain.setValueAtTime(0.08, now + idx * 0.11);
      gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.11 + 0.14);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + idx * 0.11);
      osc.stop(now + idx * 0.11 + 0.15);
    });
  } catch {
    // AudioContext blocked until user gesture
  }
}

/**
 * Dispatches a native Mobile (ServiceWorker showNotification) or PC (Web Notification)
 * stock alert notification when permission is granted.
 */
export async function dispatchDeviceStockNotification(
  title: string,
  body: string,
  tag = 'billora-low-stock'
): Promise<boolean> {
  if (typeof window === 'undefined' || !('Notification' in window)) return false;
  if (Notification.permission !== 'granted') return false;

  const options: NotificationOptions = {
    body,
    icon: '/icon.svg',
    badge: '/icon.svg',
    tag,
    requireInteraction: false,
  };

  // Prefer Service Worker registration (works reliably on Android Mobile Chrome & installed PWAs)
  try {
    if ('serviceWorker' in navigator) {
      const reg = await navigator.serviceWorker.getRegistration();
      if (reg && typeof reg.showNotification === 'function') {
        await reg.showNotification(title, options);
        return true;
      }
    }
  } catch {
    // Fall back to direct Web Notification constructor on Desktop PC
  }

  try {
    const notif = new Notification(title, options);
    notif.onclick = () => {
      window.focus();
      notif.close();
    };
    return true;
  } catch {
    return false;
  }
}

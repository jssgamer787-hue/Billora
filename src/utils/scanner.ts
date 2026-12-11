export type ScannerTransport = 'hid' | 'serial' | 'bluetooth' | 'camera';

export interface ConnectedScannerInfo {
  transport: ScannerTransport;
  name: string;
  baudRate?: number;
  suffix: 'Enter' | 'Tab';
  beepEnabled: boolean;
  connectedAt: string;
}

export interface ScannerStreamResult {
  codes: string[];
  remainder: string;
}

export interface HardwareCapabilities {
  webUsb: boolean;
  webSerial: boolean;
  webBluetooth: boolean;
  cameraBackLens: boolean;
  hidKeyboardWedge: boolean;
  webPrint: boolean;
  isSecureContext: boolean;
}

/**
 * Pure stream parser for USB Serial / Bluetooth BLE 1D barcode & 2D QR scanner machines.
 * Splits incoming ASCII chunks on CR/LF/Tab delimiters and preserves full printable ASCII
 * so both 1D barcodes (EAN-13/Code-128) AND 2D QR payloads (UPI URIs, JSON product QRs) stay intact.
 */
export function parseScannerStreamChunk(
  existingBuffer: string,
  incomingChunk: string
): ScannerStreamResult {
  const combined = existingBuffer + incomingChunk;
  const parts = combined.split(/[\r\n\t]+/);
  const endsWithTerminator = /[\r\n\t]$/.test(combined);
  const remainder = endsWithTerminator ? '' : parts.pop() ?? '';
  const codes = parts
    .map((p) => p.replace(/[^\x20-\x7E]/g, '').trim())
    .filter((p) => p.length >= 3);
  return { codes, remainder };
}

/**
 * Pure cadence detector: hardware USB/2.4GHz/BT HID barcode & QR guns emit characters
 * rapidly (typically < 45ms between keystrokes), unlike manual human typing.
 */
export function isHardwareWedgeCadence(intervalsMs: number[]): boolean {
  if (intervalsMs.length < 3) return false;
  const avg = intervalsMs.reduce((sum, v) => sum + v, 0) / intervalsMs.length;
  return avg <= 65;
}

export function isWebSerialSupported(): boolean {
  return typeof navigator !== 'undefined' && 'serial' in navigator;
}

export function isWebBluetoothScannerSupported(): boolean {
  return typeof navigator !== 'undefined' && 'bluetooth' in navigator;
}

export function getHardwareCapabilities(): HardwareCapabilities {
  const hasNav = typeof navigator !== 'undefined';
  const hasWin = typeof window !== 'undefined';
  return {
    webUsb: hasNav && 'usb' in navigator,
    webSerial: hasNav && 'serial' in navigator,
    webBluetooth: hasNav && 'bluetooth' in navigator,
    cameraBackLens: Boolean(hasNav && navigator.mediaDevices && navigator.mediaDevices.getUserMedia),
    hidKeyboardWedge: hasWin,
    webPrint: hasWin && typeof window.print === 'function',
    isSecureContext: hasWin ? Boolean(window.isSecureContext) : false,
  };
}

/**
 * Picks the best rear / back camera deviceId on Android & iOS multi-lens smartphones.
 * Falls back cleanly to `{ facingMode: { ideal: 'environment' } }`.
 */
export async function resolvePreferredBackCameraConstraints(): Promise<MediaTrackConstraints> {
  const fallback: MediaTrackConstraints = {
    facingMode: { ideal: 'environment' },
    width: { ideal: 1280 },
    height: { ideal: 720 },
  };

  if (typeof navigator === 'undefined' || !navigator.mediaDevices?.enumerateDevices) {
    return fallback;
  }

  try {
    const devices = await navigator.mediaDevices.enumerateDevices();
    const videoInputs = devices.filter((d) => d.kind === 'videoinput');
    if (videoInputs.length === 0) return fallback;

    // Prefer main rear/back camera (avoid ultra-wide/macro if labeled)
    const rearCandidates = videoInputs.filter((d) =>
      /back|rear|environment|world|main/i.test(d.label)
    );
    const preferred =
      rearCandidates.find((d) => !/wide|macro|tele|depth/i.test(d.label)) ||
      rearCandidates[rearCandidates.length - 1];

    if (preferred?.deviceId) {
      return {
        deviceId: { exact: preferred.deviceId },
        width: { ideal: 1280 },
        height: { ideal: 720 },
      };
    }
  } catch {
    // Fallback to environment facingMode
  }

  return fallback;
}

/**
 * Global USB / 2.4GHz / Bluetooth HID Barcode & 2D QR Gun listener.
 * Captures high-speed wedge scans even when no input box is focused.
 */
export function attachGlobalHidScannerListener(params: {
  suffix?: 'Enter' | 'Tab';
  onScan: (code: string) => void;
}): () => void {
  const suffixKey = params.suffix || 'Enter';
  let buffer = '';
  let times: number[] = [];
  let resetTimer: number | null = null;

  const reset = () => {
    buffer = '';
    times = [];
  };

  const handleKeyDown = (e: KeyboardEvent) => {
    const target = e.target as HTMLElement | null;
    const tag = target?.tagName?.toLowerCase() || '';
    // Do not hijack normal typing inside form inputs / textareas / contenteditable
    if (tag === 'input' || tag === 'textarea' || tag === 'select' || target?.isContentEditable) {
      return;
    }

    const now = Date.now();
    if (e.key === suffixKey || e.key === 'Enter') {
      if (buffer.length >= 4) {
        const intervals: number[] = [];
        for (let i = 1; i < times.length; i++) {
          intervals.push(times[i] - times[i - 1]);
        }
        if (isHardwareWedgeCadence(intervals)) {
          e.preventDefault();
          const scanned = buffer.trim();
          reset();
          params.onScan(scanned);
          return;
        }
      }
      reset();
      return;
    }

    if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
      if (times.length > 0 && now - times[times.length - 1] > 120) {
        reset();
      }
      buffer += e.key;
      times.push(now);
      if (resetTimer !== null) window.clearTimeout(resetTimer);
      resetTimer = window.setTimeout(reset, 260);
    }
  };

  window.addEventListener('keydown', handleKeyDown);
  return () => {
    window.removeEventListener('keydown', handleKeyDown);
    if (resetTimer !== null) window.clearTimeout(resetTimer);
  };
}

// Active hardware handles kept outside React state
let activeSerialPort: {
  close: () => Promise<void>;
} | null = null;
let activeSerialReader: ReadableStreamDefaultReader<Uint8Array> | null = null;
let activeBleScannerDevice: {
  gatt?: { connected?: boolean; disconnect?: () => void };
} | null = null;

export async function disconnectHardwareScanner(): Promise<void> {
  try {
    if (activeSerialReader) {
      await activeSerialReader.cancel().catch(() => undefined);
      activeSerialReader.releaseLock();
      activeSerialReader = null;
    }
    if (activeSerialPort) {
      await activeSerialPort.close().catch(() => undefined);
      activeSerialPort = null;
    }
    if (activeBleScannerDevice?.gatt?.connected && activeBleScannerDevice.gatt.disconnect) {
      activeBleScannerDevice.gatt.disconnect();
    }
    activeBleScannerDevice = null;
  } catch {
    // Ignore hardware disconnect errors
  }
}

/**
 * Connect a USB Serial / RS-232 / COM-Port barcode or 2D QR scanner via Web Serial API.
 * Continuously streams scanned codes into `onScan`.
 */
export async function connectSerialBarcodeScanner(
  baudRate: number,
  onScan: (barcode: string) => void,
  onDisconnect?: () => void
): Promise<ConnectedScannerInfo> {
  if (!isWebSerialSupported()) {
    throw new Error(
      'Web Serial is not available in this browser. Use Chrome/Edge on desktop, or select USB HID Gun mode (plug-and-play in all browsers).'
    );
  }

  await disconnectHardwareScanner();

  const navSerial = (
    navigator as unknown as {
      serial: {
        requestPort: () => Promise<{
          open: (opts: { baudRate: number }) => Promise<void>;
          close: () => Promise<void>;
          getInfo?: () => { usbVendorId?: number; usbProductId?: number };
          readable: ReadableStream<Uint8Array> | null;
        }>;
      };
    }
  ).serial;

  const port = await navSerial.requestPort();
  await port.open({ baudRate });
  activeSerialPort = port;

  const info = port.getInfo?.() || {};
  const label = info.usbVendorId
    ? `USB Serial Scanner (VID:${info.usbVendorId.toString(16).toUpperCase()})`
    : `USB Serial Barcode/QR Scanner (${baudRate} baud)`;

  if (port.readable) {
    const reader = port.readable.getReader();
    activeSerialReader = reader;
    const decoder = new TextDecoder();
    let buffer = '';

    void (async () => {
      try {
        while (true) {
          const { value, done } = await reader.read();
          if (done) break;
          if (value) {
            const chunk = decoder.decode(value, { stream: true });
            const parsed = parseScannerStreamChunk(buffer, chunk);
            buffer = parsed.remainder;
            for (const code of parsed.codes) {
              onScan(code);
            }
          }
        }
      } catch {
        // Port closed or unplugged
      } finally {
        try {
          reader.releaseLock();
        } catch {
          // already released
        }
        activeSerialReader = null;
        onDisconnect?.();
      }
    })();
  }

  return {
    transport: 'serial',
    name: label,
    baudRate,
    suffix: 'Enter',
    beepEnabled: true,
    connectedAt: new Date().toLocaleTimeString(),
  };
}

/**
 * Connect a Bluetooth Low Energy (BLE) 1D/2D barcode scanner via Web Bluetooth GATT notifications.
 */
export async function connectBluetoothBarcodeScanner(
  onScan: (barcode: string) => void,
  onDisconnect?: () => void
): Promise<ConnectedScannerInfo> {
  if (!isWebBluetoothScannerSupported()) {
    throw new Error(
      'Web Bluetooth is not supported in this browser. Most Bluetooth barcode guns also support Bluetooth HID mode — pair in OS settings and use HID Gun Mode.'
    );
  }

  await disconnectHardwareScanner();

  const navBt = (
    navigator as unknown as {
      bluetooth: {
        requestDevice: (opts: unknown) => Promise<{
          name?: string;
          addEventListener?: (event: string, cb: () => void) => void;
          gatt?: {
            connected?: boolean;
            connect: () => Promise<{
              getPrimaryServices: () => Promise<
                {
                  getCharacteristics: () => Promise<
                    {
                      properties: { notify?: boolean; indicate?: boolean };
                      startNotifications: () => Promise<unknown>;
                      addEventListener: (
                        event: string,
                        cb: (e: { target: { value: DataView } }) => void
                      ) => void;
                    }[]
                  >;
                }[]
              >;
            }>;
            disconnect?: () => void;
          };
        }>;
      };
    }
  ).bluetooth;

  const device = await navBt.requestDevice({
    acceptAllDevices: true,
    optionalServices: [
      '0000ffe0-0000-1000-8000-00805f9b34fb', // Common BLE serial barcode gun service
      '6e400001-b5a3-f393-e0a9-e50e24dcca9e', // Nordic UART service
      '000018f0-0000-1000-8000-00805f9b34fb',
    ],
  });

  if (!device.gatt) {
    throw new Error('Selected Bluetooth device does not expose a GATT scanner interface.');
  }

  const server = await device.gatt.connect();
  activeBleScannerDevice = device;
  device.addEventListener?.('gattserverdisconnected', () => {
    activeBleScannerDevice = null;
    onDisconnect?.();
  });

  const decoder = new TextDecoder();
  let buffer = '';
  let subscribed = false;

  try {
    const services = await server.getPrimaryServices();
    for (const service of services) {
      const chars = await service.getCharacteristics();
      for (const ch of chars) {
        if (ch.properties.notify || ch.properties.indicate) {
          await ch.startNotifications();
          ch.addEventListener('characteristicvaluechanged', (ev) => {
            const view = ev.target.value;
            const bytes = new Uint8Array(view.buffer, view.byteOffset, view.byteLength);
            const chunk = decoder.decode(bytes, { stream: true });
            const parsed = parseScannerStreamChunk(buffer, chunk);
            buffer = parsed.remainder;
            for (const code of parsed.codes) {
              onScan(code);
            }
          });
          subscribed = true;
          break;
        }
      }
      if (subscribed) break;
    }
  } catch {
    // Some Bluetooth barcode guns pair in HID profile after OS pairing
  }

  return {
    transport: 'bluetooth',
    name: device.name || 'Bluetooth Barcode/QR Scanner',
    suffix: 'Enter',
    beepEnabled: true,
    connectedAt: new Date().toLocaleTimeString(),
  };
}

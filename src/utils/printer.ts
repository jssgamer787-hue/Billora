import type { BillDesignSettings, BusinessProfile, Invoice } from '../types/borebill';
import { buildDynamicBillUpiUri, formatINR } from './billing';

export type PrinterTransport = 'browser' | 'usb' | 'serial' | 'bluetooth';

export interface ConnectedPrinterInfo {
  transport: PrinterTransport;
  name: string;
  paperWidth: '80mm' | '58mm' | 'a4';
  baudRate?: number;
  connectedAt: string;
}

interface UsbDeviceLike {
  productName?: string;
  manufacturerName?: string;
  opened: boolean;
  configuration: {
    interfaces: {
      interfaceNumber: number;
      alternate: {
        endpoints: { direction: string; endpointNumber: number }[];
      };
    }[];
  } | null;
  open: () => Promise<void>;
  selectConfiguration: (cfg: number) => Promise<void>;
  claimInterface: (iface: number) => Promise<void>;
  transferOut: (endpoint: number, data: BufferSource) => Promise<unknown>;
  close: () => Promise<void>;
}

interface SerialPortLike {
  open: (opts: { baudRate: number }) => Promise<void>;
  close: () => Promise<void>;
  getInfo?: () => { usbVendorId?: number; usbProductId?: number };
  writable: WritableStream<Uint8Array> | null;
}

interface BluetoothCharacteristicLike {
  properties?: { write?: boolean; writeWithoutResponse?: boolean };
  writeValue: (data: BufferSource) => Promise<void>;
  writeValueWithoutResponse?: (data: BufferSource) => Promise<void>;
}

interface BluetoothDeviceLike {
  name?: string;
  gatt?: {
    connected: boolean;
    connect: () => Promise<{
      getPrimaryServices: () => Promise<
        {
          getCharacteristics: () => Promise<BluetoothCharacteristicLike[]>;
        }[]
      >;
    }>;
    disconnect: () => void;
  };
}

let activeUsbDevice: UsbDeviceLike | null = null;
let activeUsbEndpoint = 1;
let activeSerialPrinterPort: SerialPortLike | null = null;
let activeBtDevice: BluetoothDeviceLike | null = null;
let activeBtCharacteristic: BluetoothCharacteristicLike | null = null;

function padRight(text: string, width: number): string {
  const clean = text.replace(/[^\x20-\x7E]/g, '');
  if (clean.length >= width) return clean.slice(0, width);
  return clean + ' '.repeat(width - clean.length);
}

function padLeft(text: string, width: number): string {
  const clean = text.replace(/[^\x20-\x7E]/g, '');
  if (clean.length >= width) return clean.slice(0, width);
  return ' '.repeat(width - clean.length) + clean;
}

function formatLineColumns(left: string, right: string, cols: number): string {
  const rightClean = right.replace(/[^\x20-\x7E]/g, '');
  const maxLeft = Math.max(4, cols - rightClean.length - 1);
  const leftClean = left.replace(/[^\x20-\x7E]/g, '').slice(0, maxLeft);
  const gap = Math.max(1, cols - leftClean.length - rightClean.length);
  return `${leftClean}${' '.repeat(gap)}${rightClean}`;
}

/**
 * Pure ESC/POS RJ11 Cash Drawer Kick pulse (supports Pin 2 and Pin 5 drawers).
 */
export function buildCashDrawerKickBytes(pin: 2 | 5 = 2): Uint8Array {
  const m = pin === 5 ? 0x01 : 0x00;
  return new Uint8Array([0x1b, 0x70, m, 0x19, 0xfa]);
}

/**
 * Builds a fast hardware self-test thermal slip with alignment ruler & test QR.
 */
export function buildHardwareTestReceiptBytes(params: {
  shopName: string;
  paperWidth: '58mm' | '80mm';
  transportLabel: string;
}): Uint8Array {
  const cols = params.paperWidth === '58mm' ? 32 : 42;
  const divider = '='.repeat(cols);
  const ruler = '1234567890'.repeat(Math.ceil(cols / 10)).slice(0, cols);
  const encoder = new TextEncoder();
  const chunks: Uint8Array[] = [];

  const pushBytes = (arr: number[]) => chunks.push(new Uint8Array(arr));
  const pushText = (str: string) => chunks.push(encoder.encode(`${str}\n`));

  pushBytes([0x1b, 0x40]); // ESC @ Initialize
  pushBytes([0x1b, 0x61, 0x01, 0x1b, 0x45, 0x01]);
  pushText((params.shopName || 'BILLORA POS').toUpperCase());
  pushBytes([0x1b, 0x45, 0x00]);
  pushText('HARDWARE PRINTER SELF-TEST');
  pushText(divider);
  pushBytes([0x1b, 0x61, 0x00]);
  pushText(formatLineColumns('Transport', params.transportLabel.toUpperCase(), cols));
  pushText(formatLineColumns('Paper Width', `${params.paperWidth} (${cols} cols)`, cols));
  pushText(formatLineColumns('Date', new Date().toLocaleDateString('en-IN'), cols));
  pushText(divider);
  pushText('Column Width Calibration:');
  pushText(ruler);
  pushText(divider);
  pushBytes([0x1b, 0x61, 0x01]);
  pushText('Printer Ready for Instant POS Billing!');
  pushText('\n\n\n');
  pushBytes([0x1d, 0x56, 0x00]); // Full cut

  const totalLen = chunks.reduce((s, c) => s + c.length, 0);
  const out = new Uint8Array(totalLen);
  let offset = 0;
  for (const c of chunks) {
    out.set(c, offset);
    offset += c.length;
  }
  return out;
}

/**
 * Builds pure ESC/POS thermal receipt bytes (supports 58mm = 32 cols and 80mm = 42 cols),
 * including native ESC/POS QR code commands for the unique per-bill Dynamic UPI QR.
 */
export function buildEscPosReceiptBytes(params: {
  invoice: Invoice;
  business: BusinessProfile;
  billDesign: BillDesignSettings;
  paperWidth?: '58mm' | '80mm';
}): Uint8Array {
  const cols = (params.paperWidth || params.billDesign.thermalPaperWidth) === '58mm' ? 32 : 42;
  const divider = '-'.repeat(cols);
  const encoder = new TextEncoder();
  const chunks: Uint8Array[] = [];

  const pushBytes = (arr: number[]) => chunks.push(new Uint8Array(arr));
  const pushText = (str: string) => chunks.push(encoder.encode(`${str}\n`));

  // ESC @ (Initialize printer)
  pushBytes([0x1b, 0x40]);

  // Center align + Bold ON for Shop Name
  pushBytes([0x1b, 0x61, 0x01, 0x1b, 0x45, 0x01]);
  pushText((params.business.businessName || 'BILLORA SHOP').toUpperCase());
  pushBytes([0x1b, 0x45, 0x00]);
  if (params.business.address) {
    pushText(params.business.address.slice(0, cols));
  }
  if (params.business.gstin) {
    pushText(`GSTIN: ${params.business.gstin}`);
  }
  if (params.business.phone) {
    pushText(`Ph: ${params.business.phone}`);
  }
  pushText(divider);

  // Left align for bill metadata & line items
  pushBytes([0x1b, 0x61, 0x00]);
  pushText(formatLineColumns(`Bill: ${params.invoice.invoiceNumber}`, params.invoice.date, cols));
  pushText(
    formatLineColumns(
      `Party: ${params.invoice.partyName}`,
      params.invoice.paymentMode.toUpperCase(),
      cols
    )
  );
  pushText(divider);
  pushText(formatLineColumns('ITEM (QTY x RATE)', 'AMOUNT', cols));
  pushText(divider);

  for (const line of params.invoice.items) {
    pushText(padRight(line.name, cols));
    const leftDetail = `${line.qty} ${line.unit} x Rs.${line.rate.toFixed(2)} (${line.gstRate}%)`;
    const rightAmt = `Rs.${line.lineTotal.toFixed(2)}`;
    pushText(formatLineColumns(leftDetail, rightAmt, cols));
  }

  pushText(divider);
  pushText(formatLineColumns('Taxable Subtotal', `Rs.${params.invoice.subtotal.toFixed(2)}`, cols));
  if (params.invoice.isInterState) {
    pushText(formatLineColumns('IGST', `Rs.${params.invoice.igst.toFixed(2)}`, cols));
  } else {
    pushText(formatLineColumns('CGST', `Rs.${params.invoice.cgst.toFixed(2)}`, cols));
    pushText(formatLineColumns('SGST', `Rs.${params.invoice.sgst.toFixed(2)}`, cols));
  }
  pushText(divider);

  // Bold Grand Total
  pushBytes([0x1b, 0x45, 0x01]);
  pushText(
    formatLineColumns('NET PAYABLE', `Rs.${params.invoice.grandTotal.toFixed(2)}`, cols)
  );
  pushBytes([0x1b, 0x45, 0x00]);
  pushText(formatLineColumns('Status', params.invoice.status.toUpperCase(), cols));

  // Native ESC/POS QR Code (GS ( k) for Dynamic Per-Bill UPI Payment QR
  if (params.billDesign.showShopUpiQr && params.billDesign.shopUpiId.trim()) {
    const dynamicQr = buildDynamicBillUpiUri({
      shopUpiId: params.billDesign.shopUpiId,
      shopName: params.business.businessName,
      invoiceNumber: params.invoice.invoiceNumber,
      amount: params.invoice.balanceDue > 0 ? params.invoice.balanceDue : params.invoice.grandTotal,
    });
    const qrPayload = encoder.encode(dynamicQr.upiUri);
    const storeLen = qrPayload.length + 3;
    const pL = storeLen & 0xff;
    const pH = (storeLen >> 8) & 0xff;

    pushBytes([0x1b, 0x61, 0x01]); // center
    pushText('');
    pushText(`SCAN TO PAY ${formatINR(dynamicQr.amount, false).replace('₹', 'Rs.')}`);
    pushText(`UPI: ${params.billDesign.shopUpiId.trim()}`);
    // Model 2
    pushBytes([0x1d, 0x28, 0x6b, 0x04, 0x00, 0x31, 0x41, 0x32, 0x00]);
    // Module size 5
    pushBytes([0x1d, 0x28, 0x6b, 0x03, 0x00, 0x31, 0x43, 0x05]);
    // Error correction M (49)
    pushBytes([0x1d, 0x28, 0x6b, 0x03, 0x00, 0x31, 0x45, 0x31]);
    // Store data
    pushBytes([0x1d, 0x28, 0x6b, pL, pH, 0x31, 0x50, 0x30]);
    chunks.push(qrPayload);
    // Print QR
    pushBytes([0x1d, 0x28, 0x6b, 0x03, 0x00, 0x31, 0x51, 0x30]);
    pushText(`Ref: ${dynamicQr.transactionRef}`);
  }

  pushBytes([0x1b, 0x61, 0x01]);
  pushText('');
  pushText(params.billDesign.termsText.slice(0, cols));
  pushText('Thank you! Billed on Billora');
  pushText('\n\n\n');

  // GS V 0 (Full Cut)
  pushBytes([0x1d, 0x56, 0x00]);

  const totalLen = chunks.reduce((s, c) => s + c.length, 0);
  const out = new Uint8Array(totalLen);
  let offset = 0;
  for (const c of chunks) {
    out.set(c, offset);
    offset += c.length;
  }
  return out;
}

export function isWebUsbSupported(): boolean {
  return typeof navigator !== 'undefined' && 'usb' in navigator;
}

export function isWebSerialPrinterSupported(): boolean {
  return typeof navigator !== 'undefined' && 'serial' in navigator;
}

export function isWebBluetoothSupported(): boolean {
  return typeof navigator !== 'undefined' && 'bluetooth' in navigator;
}

export async function connectUsbThermalPrinter(
  paperWidth: '80mm' | '58mm'
): Promise<ConnectedPrinterInfo> {
  const nav = navigator as unknown as {
    usb?: { requestDevice: (opts: { filters: { classCode?: number }[] }) => Promise<UsbDeviceLike> };
  };
  if (!nav.usb) {
    throw new Error(
      'WebUSB is not supported in this browser. Use Chrome/Edge over HTTPS or use Direct Browser Print.'
    );
  }
  await disconnectDirectPrinter();
  // USB Printer class code is 0x07
  const device = await nav.usb.requestDevice({ filters: [{ classCode: 7 }] });
  await device.open();
  if (device.configuration === null) {
    await device.selectConfiguration(1);
  }
  const iface = device.configuration?.interfaces[0];
  if (iface) {
    await device.claimInterface(iface.interfaceNumber);
    const outEp = iface.alternate.endpoints.find((ep) => ep.direction === 'out');
    if (outEp) {
      activeUsbEndpoint = outEp.endpointNumber;
    }
  }
  activeUsbDevice = device;

  return {
    transport: 'usb',
    name: device.productName || device.manufacturerName || 'USB Thermal Printer',
    paperWidth,
    connectedAt: new Date().toLocaleTimeString(),
  };
}

/**
 * Connect USB-to-Serial / COM / Bluetooth-SPP ESC/POS thermal printers (TVS, Rugtek, Everycom, Epson, Xprinter)
 * via Web Serial API.
 */
export async function connectSerialThermalPrinter(
  paperWidth: '80mm' | '58mm',
  baudRate = 9600
): Promise<ConnectedPrinterInfo> {
  const nav = navigator as unknown as {
    serial?: { requestPort: () => Promise<SerialPortLike> };
  };
  if (!nav.serial) {
    throw new Error(
      'Web Serial is not supported in this browser. Use Chrome/Edge desktop or Direct Browser Print.'
    );
  }
  await disconnectDirectPrinter();
  const port = await nav.serial.requestPort();
  await port.open({ baudRate });
  activeSerialPrinterPort = port;
  const info = port.getInfo?.() || {};
  const label = info.usbVendorId
    ? `Serial Thermal Printer (VID:${info.usbVendorId.toString(16).toUpperCase()})`
    : `Serial / COM Thermal Printer (${baudRate} baud)`;

  return {
    transport: 'serial',
    name: label,
    paperWidth,
    baudRate,
    connectedAt: new Date().toLocaleTimeString(),
  };
}

export async function connectBluetoothThermalPrinter(
  paperWidth: '80mm' | '58mm'
): Promise<ConnectedPrinterInfo> {
  const nav = navigator as unknown as {
    bluetooth?: {
      requestDevice: (opts: {
        acceptAllDevices: boolean;
        optionalServices: string[];
      }) => Promise<BluetoothDeviceLike>;
    };
  };
  if (!nav.bluetooth) {
    throw new Error(
      'Web Bluetooth is not supported in this browser. Use Chrome/Edge or Direct Browser Print.'
    );
  }
  await disconnectDirectPrinter();
  const device = await nav.bluetooth.requestDevice({
    acceptAllDevices: true,
    optionalServices: [
      '000018f0-0000-1000-8000-00805f9b34fb',
      '49535343-fe7d-4ae5-8fa9-9fafd205e455',
      '0000ff00-0000-1000-8000-00805f9b34fb',
      'e7810a71-73ae-499d-8c15-faa9aef0c3f2',
    ],
  });
  const server = await device.gatt?.connect();
  if (!server) {
    throw new Error('Could not establish Bluetooth GATT connection to thermal printer.');
  }
  const services = await server.getPrimaryServices();
  let foundChar: BluetoothCharacteristicLike | null = null;
  for (const svc of services) {
    const chars = await svc.getCharacteristics();
    for (const ch of chars) {
      if (ch.properties?.write || ch.properties?.writeWithoutResponse) {
        foundChar = ch;
        break;
      }
    }
    if (foundChar) break;
  }
  if (!foundChar) {
    throw new Error('Paired Bluetooth device does not expose a writable ESC/POS print channel.');
  }

  activeBtDevice = device;
  activeBtCharacteristic = foundChar;

  return {
    transport: 'bluetooth',
    name: device.name || 'Bluetooth Thermal Printer',
    paperWidth,
    connectedAt: new Date().toLocaleTimeString(),
  };
}

/**
 * Attempts 1-click reconnect to previously authorized USB or Serial thermal printers.
 */
export async function tryReconnectPairedPrinter(
  paperWidth: '80mm' | '58mm',
  baudRate = 9600
): Promise<ConnectedPrinterInfo | null> {
  const nav = navigator as unknown as {
    usb?: { getDevices: () => Promise<UsbDeviceLike[]> };
    serial?: { getPorts: () => Promise<SerialPortLike[]> };
  };

  if (nav.usb) {
    try {
      const devices = await nav.usb.getDevices();
      if (devices.length > 0) {
        const device = devices[0];
        if (!device.opened) {
          await device.open();
          if (device.configuration === null) await device.selectConfiguration(1);
          const iface = device.configuration?.interfaces[0];
          if (iface) {
            await device.claimInterface(iface.interfaceNumber);
            const outEp = iface.alternate.endpoints.find((ep) => ep.direction === 'out');
            if (outEp) activeUsbEndpoint = outEp.endpointNumber;
          }
        }
        activeUsbDevice = device;
        return {
          transport: 'usb',
          name: device.productName || device.manufacturerName || 'Paired USB Thermal Printer',
          paperWidth,
          connectedAt: new Date().toLocaleTimeString(),
        };
      }
    } catch {
      // Try serial next
    }
  }

  if (nav.serial) {
    try {
      const ports = await nav.serial.getPorts();
      if (ports.length > 0) {
        const port = ports[0];
        try {
          await port.open({ baudRate });
        } catch {
          // Already open
        }
        activeSerialPrinterPort = port;
        return {
          transport: 'serial',
          name: `Paired Serial Printer (${baudRate} baud)`,
          paperWidth,
          baudRate,
          connectedAt: new Date().toLocaleTimeString(),
        };
      }
    } catch {
      // Ignore
    }
  }

  return null;
}

export async function disconnectDirectPrinter(): Promise<void> {
  try {
    if (activeUsbDevice?.opened) {
      await activeUsbDevice.close();
    }
  } catch {
    // ignore close error
  }
  try {
    if (activeSerialPrinterPort) {
      await activeSerialPrinterPort.close();
    }
  } catch {
    // ignore close error
  }
  try {
    if (activeBtDevice?.gatt?.connected) {
      activeBtDevice.gatt.disconnect();
    }
  } catch {
    // ignore disconnect error
  }
  activeUsbDevice = null;
  activeSerialPrinterPort = null;
  activeBtDevice = null;
  activeBtCharacteristic = null;
}

export async function sendRawBytesToConnectedPrinter(bytes: Uint8Array): Promise<boolean> {
  if (activeUsbDevice && activeUsbDevice.opened) {
    await activeUsbDevice.transferOut(activeUsbEndpoint, new Uint8Array(bytes));
    return true;
  }
  if (activeSerialPrinterPort?.writable) {
    const writer = activeSerialPrinterPort.writable.getWriter();
    try {
      await writer.write(new Uint8Array(bytes));
    } finally {
      writer.releaseLock();
    }
    return true;
  }
  if (activeBtCharacteristic && activeBtDevice?.gatt?.connected) {
    // Bluetooth LE MTU chunking (100 bytes per packet for broad thermal printer compatibility)
    const chunkSize = 100;
    for (let i = 0; i < bytes.length; i += chunkSize) {
      const slice = bytes.slice(i, i + chunkSize);
      if (activeBtCharacteristic.writeValueWithoutResponse) {
        await activeBtCharacteristic.writeValueWithoutResponse(slice);
      } else {
        await activeBtCharacteristic.writeValue(slice);
      }
    }
    return true;
  }
  return false;
}

export async function triggerCashDrawerKick(pin: 2 | 5 = 2): Promise<boolean> {
  return sendRawBytesToConnectedPrinter(buildCashDrawerKickBytes(pin));
}

export function triggerDirectWebPrint(): void {
  window.print();
}

export { padLeft, padRight };

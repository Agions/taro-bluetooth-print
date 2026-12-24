/**
 * WebUSB Adapter
 * Implements IPrinterAdapter for PC browsers via the WebUSB API
 * (driverless USB thermal receipt/label printers).
 *
 * Zero external dependencies and safe in non-browser runtimes (mini-programs / Node.js).
 */

import { IAdapterOptions, PrinterState } from '@/types';
import { BaseAdapter } from './BaseAdapter';
import { normalizeError } from '@/utils/normalizeError';
import { BluetoothPrintError, ErrorCode } from '@/errors/BaseError';

/** Minimal WebUSB device shape (avoids requiring @types/w3c-web-usb). */
export interface USBDeviceLike {
  readonly vendorId: number;
  readonly productId: number;
  readonly productName?: string;
  readonly serialNumber?: string;
  readonly opened: boolean;
  readonly configuration: {
    configurationValue: number;
    interfaces: Array<{
      interfaceNumber: number;
      alternate: {
        interfaceClass: number;
        endpoints: Array<{ endpointNumber: number; direction: 'in' | 'out'; type: string }>;
      };
    }>;
  } | null;
  open(): Promise<void>;
  close(): Promise<void>;
  selectConfiguration(configurationValue: number): Promise<void>;
  claimInterface(interfaceNumber: number): Promise<void>;
  releaseInterface(interfaceNumber: number): Promise<void>;
  transferOut(
    endpointNumber: number,
    data: BufferSource
  ): Promise<{ status: string; bytesWritten: number }>;
}

export interface WebUSBRequestOptions {
  /** Optional USB device filters (empty array matches all devices) */
  filters?: Array<{ vendorId?: number; productId?: number; classCode?: number }>;
}

export interface WebUSBAdapterOptions {
  /** Default chunk size in bytes (default: 4096) */
  defaultChunkSize?: number;
  /** Default delay between chunks in ms (default: 0) */
  defaultDelay?: number;
}

interface USBConnectionEntry {
  device: USBDeviceLike;
  interfaceNumber: number | null;
  outEndpointNumber: number | null;
}

function getNavigatorUsb():
  | { requestDevice(options: WebUSBRequestOptions): Promise<USBDeviceLike> }
  | undefined {
  const nav = (globalThis as { navigator?: { usb?: unknown } }).navigator;
  const usb = nav?.usb as
    | { requestDevice?: (options: WebUSBRequestOptions) => Promise<USBDeviceLike> }
    | undefined;
  return typeof usb?.requestDevice === 'function'
    ? (usb as { requestDevice(options: WebUSBRequestOptions): Promise<USBDeviceLike> })
    : undefined;
}

/**
 * WebUSB adapter for PC browsers (Chrome, Edge, Opera, Electron renderer).
 */
export class WebUSBAdapter extends BaseAdapter {
  private readonly connections = new Map<string, USBConnectionEntry>();
  private readonly options: Required<WebUSBAdapterOptions>;
  private deviceCounter = 0;

  constructor(options: WebUSBAdapterOptions = {}) {
    super();
    this.options = {
      defaultChunkSize: options.defaultChunkSize ?? 4096,
      defaultDelay: options.defaultDelay ?? 0,
    };
  }

  /**
   * Check if the WebUSB API is supported in the current runtime.
   */
  static isSupported(): boolean {
    return getNavigatorUsb() !== undefined;
  }

  /**
   * Prompt the user to select a USB printer (must be called from a user gesture).
   */
  async requestDevice(
    options: WebUSBRequestOptions = { filters: [] }
  ): Promise<{ deviceId: string; device: USBDeviceLike }> {
    const usb = getNavigatorUsb();
    if (!usb) {
      throw new BluetoothPrintError(
        ErrorCode.PLATFORM_NOT_SUPPORTED,
        'WebUSB API is not supported in this runtime. Please use Chrome/Edge over HTTPS or localhost.'
      );
    }

    try {
      const device = await usb.requestDevice({ filters: options.filters ?? [] });
      const serial = device.serialNumber || `${++this.deviceCounter}`;
      const deviceId = `usb_${device.vendorId}_${device.productId}_${serial}`;
      this.connections.set(deviceId, {
        device,
        interfaceNumber: null,
        outEndpointNumber: null,
      });
      return { deviceId, device };
    } catch (error) {
      const message = normalizeError(error).message;
      if (message.includes('No device selected') || message.toLowerCase().includes('cancel')) {
        throw new BluetoothPrintError(
          ErrorCode.CONNECTION_FAILED,
          'User cancelled USB device selection',
          normalizeError(error)
        );
      }
      throw new BluetoothPrintError(
        ErrorCode.CONNECTION_FAILED,
        'Failed to request USB device',
        normalizeError(error)
      );
    }
  }

  /**
   * Open the USB device, claim its printer/bulk-out interface, and prepare for writing.
   */
  async connect(deviceId: string): Promise<void> {
    this.validateDeviceId(deviceId);

    const entry = this.connections.get(deviceId);
    if (!entry) {
      throw new BluetoothPrintError(
        ErrorCode.DEVICE_NOT_FOUND,
        `USB device "${deviceId}" not found. Call requestDevice() inside a user gesture first.`
      );
    }

    if (entry.device.opened && entry.outEndpointNumber !== null) {
      this.updateState(PrinterState.CONNECTED);
      return;
    }

    this.updateState(PrinterState.CONNECTING);
    try {
      if (!entry.device.opened) {
        await entry.device.open();
      }
      if (!entry.device.configuration) {
        await entry.device.selectConfiguration(1);
      }

      const target = this.findOutEndpoint(entry.device);
      if (!target) {
        throw new BluetoothPrintError(
          ErrorCode.CHARACTERISTIC_NOT_FOUND,
          'No bulk OUT endpoint found on the selected USB device.'
        );
      }

      await entry.device.claimInterface(target.interfaceNumber);
      entry.interfaceNumber = target.interfaceNumber;
      entry.outEndpointNumber = target.endpointNumber;

      this.updateState(PrinterState.CONNECTED);
      this.logger.info('USB device connected:', deviceId);
    } catch (error) {
      this.updateState(PrinterState.DISCONNECTED);
      if (error instanceof BluetoothPrintError) {
        throw error;
      }
      throw new BluetoothPrintError(
        ErrorCode.CONNECTION_FAILED,
        `Failed to connect USB device "${deviceId}"`,
        normalizeError(error)
      );
    }
  }

  /**
   * Release the USB interface and close the device.
   */
  async disconnect(deviceId: string): Promise<void> {
    this.validateDeviceId(deviceId);

    const entry = this.connections.get(deviceId);
    if (!entry) {
      return;
    }

    this.updateState(PrinterState.DISCONNECTING);
    try {
      if (entry.interfaceNumber !== null && entry.device.opened) {
        await entry.device.releaseInterface(entry.interfaceNumber);
      }
      if (entry.device.opened) {
        await entry.device.close();
      }
    } catch (error) {
      this.logger.warn('Error disconnecting USB device:', error);
    } finally {
      entry.interfaceNumber = null;
      entry.outEndpointNumber = null;
      this.cleanupDevice(deviceId);
      this.updateState(PrinterState.DISCONNECTED);
    }
  }

  /**
   * Write binary print data to the connected USB device via bulk OUT transfer.
   */
  async write(deviceId: string, buffer: ArrayBuffer, options?: IAdapterOptions): Promise<void> {
    this.validateDeviceId(deviceId);
    this.validateBuffer(buffer);

    const entry = this.connections.get(deviceId);
    if (!entry || !entry.device.opened || entry.outEndpointNumber === null) {
      throw new BluetoothPrintError(
        ErrorCode.DEVICE_DISCONNECTED,
        'USB device is not connected. Call connect() first.'
      );
    }

    const data = new Uint8Array(buffer);
    if (data.length === 0) {
      return;
    }

    const chunkSize = options?.chunkSize ?? this.options.defaultChunkSize;
    const delay = options?.delay ?? this.options.defaultDelay;
    const retries = options?.retries ?? 3;

    for (let i = 0; i < data.length; i += chunkSize) {
      const chunk = data.slice(i, i + chunkSize);
      let attempt = 0;

      while (attempt <= retries) {
        try {
          const result = await entry.device.transferOut(entry.outEndpointNumber, chunk);
          if (result.status !== 'ok') {
            throw new Error(`USB transferOut status: ${result.status}`);
          }
          options?.onProgress?.(Math.min(i + chunk.length, data.length), data.length);
          break;
        } catch (error) {
          attempt++;
          if (attempt > retries) {
            throw new BluetoothPrintError(
              ErrorCode.WRITE_FAILED,
              `Failed to write USB chunk at offset ${i}`,
              normalizeError(error)
            );
          }
          await new Promise(resolve => setTimeout(resolve, Math.max(delay, 10) * attempt));
        }
      }

      if (delay > 0 && i + chunkSize < data.length) {
        await new Promise(resolve => setTimeout(resolve, delay));
      }
    }
  }

  /**
   * Find the first OUT endpoint (preferring USB Printer Class 0x07).
   */
  private findOutEndpoint(
    device: USBDeviceLike
  ): { interfaceNumber: number; endpointNumber: number } | null {
    const interfaces = device.configuration?.interfaces ?? [];
    const sorted = [...interfaces].sort((a, b) => {
      const aIsPrinter = a.alternate.interfaceClass === 7 ? 0 : 1;
      const bIsPrinter = b.alternate.interfaceClass === 7 ? 0 : 1;
      return aIsPrinter - bIsPrinter;
    });

    for (const iface of sorted) {
      const outEndpoint = iface.alternate.endpoints.find(ep => ep.direction === 'out');
      if (outEndpoint) {
        return {
          interfaceNumber: iface.interfaceNumber,
          endpointNumber: outEndpoint.endpointNumber,
        };
      }
    }
    return null;
  }

  /**
   * Release all USB devices and listeners.
   */
  destroy(): void {
    for (const entry of this.connections.values()) {
      try {
        if (entry.interfaceNumber !== null && entry.device.opened) {
          void entry.device.releaseInterface(entry.interfaceNumber);
        }
        if (entry.device.opened) {
          void entry.device.close();
        }
      } catch (error) {
        this.logger.warn('Error during WebUSBAdapter destroy:', error);
      }
    }
    this.connections.clear();
    super.destroy();
  }
}

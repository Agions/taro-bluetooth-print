/**
 * Web Serial Adapter
 * Implements IPrinterAdapter for PC browsers via the Web Serial API
 * (USB-to-Serial thermal printers, Bluetooth SPP virtual COM ports, etc.).
 *
 * Zero external dependencies and safe in non-browser runtimes (mini-programs / Node.js).
 */

import { IAdapterOptions, PrinterState } from '@/types';
import { BaseAdapter } from './BaseAdapter';
import { normalizeError } from '@/utils/normalizeError';
import { BluetoothPrintError, ErrorCode } from '@/errors/BaseError';

/** Minimal Web Serial port shape (avoids requiring @types/w3c-web-serial). */
export interface SerialPortLike {
  open(options: {
    baudRate: number;
    dataBits?: number;
    stopBits?: number;
    parity?: string;
  }): Promise<void>;
  close(): Promise<void>;
  readonly writable: {
    getWriter(): {
      write(chunk: Uint8Array): Promise<void>;
      releaseLock(): void;
    };
  } | null;
  getInfo?(): { usbVendorId?: number; usbProductId?: number };
}

export interface WebSerialRequestOptions {
  /** Optional USB vendor/product filters */
  filters?: Array<{ usbVendorId?: number; usbProductId?: number }>;
}

export interface WebSerialAdapterOptions {
  /** Serial baud rate (default: 9600) */
  baudRate?: number;
  /** Data bits (default: 8) */
  dataBits?: number;
  /** Stop bits (default: 1) */
  stopBits?: number;
  /** Parity (default: 'none') */
  parity?: 'none' | 'even' | 'odd';
  /** Default chunk size in bytes for serial writes (default: 512) */
  defaultChunkSize?: number;
  /** Default delay between chunks in ms (default: 5) */
  defaultDelay?: number;
}

interface SerialConnectionEntry {
  port: SerialPortLike;
  writer: { write(chunk: Uint8Array): Promise<void>; releaseLock(): void } | null;
  opened: boolean;
}

function getNavigatorSerial():
  | { requestPort(options?: WebSerialRequestOptions): Promise<SerialPortLike> }
  | undefined {
  const nav = (globalThis as { navigator?: { serial?: unknown } }).navigator;
  const serial = nav?.serial as
    | { requestPort?: (options?: WebSerialRequestOptions) => Promise<SerialPortLike> }
    | undefined;
  return typeof serial?.requestPort === 'function'
    ? (serial as { requestPort(options?: WebSerialRequestOptions): Promise<SerialPortLike> })
    : undefined;
}

/**
 * Web Serial adapter for PC browsers (Chrome, Edge, Opera, Electron renderer).
 */
export class WebSerialAdapter extends BaseAdapter {
  private readonly connections = new Map<string, SerialConnectionEntry>();
  private readonly options: Required<WebSerialAdapterOptions>;
  private portCounter = 0;

  constructor(options: WebSerialAdapterOptions = {}) {
    super();
    this.options = {
      baudRate: options.baudRate ?? 9600,
      dataBits: options.dataBits ?? 8,
      stopBits: options.stopBits ?? 1,
      parity: options.parity ?? 'none',
      defaultChunkSize: options.defaultChunkSize ?? 512,
      defaultDelay: options.defaultDelay ?? 5,
    };
  }

  /**
   * Check if the Web Serial API is supported in the current runtime.
   */
  static isSupported(): boolean {
    return getNavigatorSerial() !== undefined;
  }

  /**
   * Prompt the user to select a serial port (must be called from a user gesture).
   * Returns a generated deviceId that can be passed to `connect(deviceId)`.
   */
  async requestPort(
    options?: WebSerialRequestOptions
  ): Promise<{ deviceId: string; port: SerialPortLike }> {
    const serial = getNavigatorSerial();
    if (!serial) {
      throw new BluetoothPrintError(
        ErrorCode.PLATFORM_NOT_SUPPORTED,
        'Web Serial API is not supported in this runtime. Please use Chrome/Edge over HTTPS or localhost.'
      );
    }

    try {
      const port = await serial.requestPort(options);
      const info = port.getInfo?.();
      const deviceId =
        info?.usbVendorId !== undefined
          ? `serial_${info.usbVendorId}_${info.usbProductId ?? 0}_${++this.portCounter}`
          : `serial_port_${++this.portCounter}`;
      this.connections.set(deviceId, { port, writer: null, opened: false });
      return { deviceId, port };
    } catch (error) {
      const message = normalizeError(error).message;
      if (message.includes('No port selected') || message.toLowerCase().includes('cancel')) {
        throw new BluetoothPrintError(
          ErrorCode.CONNECTION_FAILED,
          'User cancelled serial port selection',
          normalizeError(error)
        );
      }
      throw new BluetoothPrintError(
        ErrorCode.CONNECTION_FAILED,
        'Failed to request serial port',
        normalizeError(error)
      );
    }
  }

  /**
   * Open and connect to a serial port previously selected via `requestPort()`.
   */
  async connect(deviceId: string): Promise<void> {
    this.validateDeviceId(deviceId);

    const entry = this.connections.get(deviceId);
    if (!entry) {
      throw new BluetoothPrintError(
        ErrorCode.DEVICE_NOT_FOUND,
        `Serial port "${deviceId}" not found. Call requestPort() inside a user gesture first.`
      );
    }

    if (entry.opened) {
      this.updateState(PrinterState.CONNECTED);
      return;
    }

    this.updateState(PrinterState.CONNECTING);
    try {
      await entry.port.open({
        baudRate: this.options.baudRate,
        dataBits: this.options.dataBits,
        stopBits: this.options.stopBits,
        parity: this.options.parity,
      });
      entry.opened = true;
      entry.writer = entry.port.writable ? entry.port.writable.getWriter() : null;
      this.updateState(PrinterState.CONNECTED);
      this.logger.info('Serial port connected:', deviceId);
    } catch (error) {
      this.updateState(PrinterState.DISCONNECTED);
      throw new BluetoothPrintError(
        ErrorCode.CONNECTION_FAILED,
        `Failed to open serial port "${deviceId}"`,
        normalizeError(error)
      );
    }
  }

  /**
   * Close and disconnect from the serial port.
   */
  async disconnect(deviceId: string): Promise<void> {
    this.validateDeviceId(deviceId);

    const entry = this.connections.get(deviceId);
    if (!entry) {
      return;
    }

    this.updateState(PrinterState.DISCONNECTING);
    try {
      if (entry.writer) {
        entry.writer.releaseLock();
        entry.writer = null;
      }
      if (entry.opened) {
        await entry.port.close();
        entry.opened = false;
      }
    } catch (error) {
      this.logger.warn('Error closing serial port:', error);
    } finally {
      this.cleanupDevice(deviceId);
      this.updateState(PrinterState.DISCONNECTED);
    }
  }

  /**
   * Write binary print data to the connected serial port.
   */
  async write(deviceId: string, buffer: ArrayBuffer, options?: IAdapterOptions): Promise<void> {
    this.validateDeviceId(deviceId);
    this.validateBuffer(buffer);

    const entry = this.connections.get(deviceId);
    if (!entry || !entry.opened || !entry.writer) {
      throw new BluetoothPrintError(
        ErrorCode.DEVICE_DISCONNECTED,
        'Serial port is not connected. Call connect() first.'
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
          await entry.writer.write(chunk);
          options?.onProgress?.(Math.min(i + chunk.length, data.length), data.length);
          break;
        } catch (error) {
          attempt++;
          if (attempt > retries) {
            throw new BluetoothPrintError(
              ErrorCode.WRITE_FAILED,
              `Failed to write serial chunk at offset ${i}`,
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
   * Release all serial ports and listeners.
   */
  destroy(): void {
    for (const entry of this.connections.values()) {
      try {
        entry.writer?.releaseLock();
        if (entry.opened) {
          void entry.port.close();
        }
      } catch (error) {
        this.logger.warn('Error during WebSerialAdapter destroy:', error);
      }
    }
    this.connections.clear();
    super.destroy();
  }
}

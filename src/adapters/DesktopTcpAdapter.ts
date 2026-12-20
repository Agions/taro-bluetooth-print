/**
 * Desktop TCP Adapter
 * Implements IPrinterAdapter for LAN/Ethernet thermal printers (default port 9100)
 * in Electron, Tauri, or Node.js environments.
 *
 * Uses an injectable `socketFactory` (or `globalThis.__PRINTER_TCP_BRIDGE__`)
 * so this package NEVER statically imports Node's `net` module and remains safe
 * to bundle for browsers and mini-programs.
 */

import { IAdapterOptions, PrinterState } from '@/types';
import { BaseAdapter } from './BaseAdapter';
import { normalizeError } from '@/utils/normalizeError';
import { BluetoothPrintError, ErrorCode } from '@/errors/BaseError';

/** Minimal TCP socket interface satisfied by Electron IPC, Tauri invoke, or Node net.Socket wrappers. */
export interface TcpSocketLike {
  connect(host: string, port: number): Promise<void>;
  write(data: Uint8Array): Promise<void>;
  close(): Promise<void>;
}

/** Factory function that creates a TCP socket wrapper. */
export type TcpSocketFactory = () => TcpSocketLike;

/** Options for DesktopTcpAdapter. */
export interface DesktopTcpAdapterOptions {
  /** Custom TCP socket factory (preferred in Electron main / Node.js / Tauri). */
  socketFactory?: TcpSocketFactory;
  /** Default TCP port for raw thermal printing (default: 9100). */
  defaultPort?: number;
  /** Default chunk size in bytes (default: 4096). */
  defaultChunkSize?: number;
  /** Default delay between chunks in ms (default: 0). */
  defaultDelay?: number;
}

interface GlobalTcpBridgeHost {
  __PRINTER_TCP_BRIDGE__?: {
    createSocket?: TcpSocketFactory;
  };
}

function getGlobalSocketFactory(): TcpSocketFactory | undefined {
  const bridge = (globalThis as GlobalTcpBridgeHost).__PRINTER_TCP_BRIDGE__;
  return typeof bridge?.createSocket === 'function' ? bridge.createSocket : undefined;
}

function parseHostPort(deviceId: string, defaultPort: number): { host: string; port: number } {
  const trimmed = deviceId.trim();
  const lastColon = trimmed.lastIndexOf(':');
  if (lastColon > 0 && !trimmed.endsWith(']')) {
    const maybePort = Number(trimmed.slice(lastColon + 1));
    if (Number.isInteger(maybePort) && maybePort > 0 && maybePort <= 65535) {
      return { host: trimmed.slice(0, lastColon), port: maybePort };
    }
  }
  return { host: trimmed, port: defaultPort };
}

/**
 * Desktop LAN TCP (9100) adapter with zero Node.js static imports.
 *
 * `deviceId` format: `"192.168.1.100:9100"` or `"192.168.1.100"` (uses `defaultPort`).
 */
export class DesktopTcpAdapter extends BaseAdapter {
  private readonly socketFactory?: TcpSocketFactory;
  private readonly defaultPort: number;
  private readonly defaultChunkSize: number;
  private readonly defaultDelay: number;
  private readonly sockets = new Map<string, TcpSocketLike>();

  constructor(options: DesktopTcpAdapterOptions = {}) {
    super();
    this.socketFactory = options.socketFactory;
    this.defaultPort = options.defaultPort ?? 9100;
    this.defaultChunkSize = options.defaultChunkSize ?? 4096;
    this.defaultDelay = options.defaultDelay ?? 0;
  }

  /**
   * Check whether a global TCP bridge is available in the current runtime.
   */
  static isSupported(): boolean {
    return getGlobalSocketFactory() !== undefined;
  }

  /**
   * Connect to a LAN printer at `deviceId` (`host` or `host:port`).
   */
  async connect(deviceId: string): Promise<void> {
    this.validateDeviceId(deviceId);

    if (this.sockets.has(deviceId)) {
      this.updateState(PrinterState.CONNECTED);
      return;
    }

    const factory = this.socketFactory ?? getGlobalSocketFactory();
    if (!factory) {
      throw new BluetoothPrintError(
        ErrorCode.PLATFORM_NOT_SUPPORTED,
        'Desktop TCP bridge is not available. Pass options.socketFactory or inject globalThis.__PRINTER_TCP_BRIDGE__.'
      );
    }

    const { host, port } = parseHostPort(deviceId, this.defaultPort);
    this.updateState(PrinterState.CONNECTING);

    try {
      const socket = factory();
      await socket.connect(host, port);
      this.sockets.set(deviceId, socket);
      this.updateState(PrinterState.CONNECTED);
      this.logger.info(`TCP printer connected: ${host}:${port}`);
    } catch (error) {
      this.updateState(PrinterState.DISCONNECTED);
      throw new BluetoothPrintError(
        ErrorCode.CONNECTION_FAILED,
        `Failed to connect TCP printer at ${host}:${port}`,
        normalizeError(error)
      );
    }
  }

  /**
   * Close the TCP connection to the printer.
   */
  async disconnect(deviceId: string): Promise<void> {
    this.validateDeviceId(deviceId);
    const socket = this.sockets.get(deviceId);
    if (!socket) {
      return;
    }

    this.updateState(PrinterState.DISCONNECTING);
    try {
      await socket.close();
    } catch (error) {
      this.logger.warn(`Error closing TCP socket for ${deviceId}:`, error);
    } finally {
      this.sockets.delete(deviceId);
      this.cleanupDevice(deviceId);
      this.updateState(PrinterState.DISCONNECTED);
    }
  }

  /**
   * Write binary print commands over the TCP socket.
   */
  async write(deviceId: string, buffer: ArrayBuffer, options?: IAdapterOptions): Promise<void> {
    this.validateDeviceId(deviceId);
    this.validateBuffer(buffer);

    const socket = this.sockets.get(deviceId);
    if (!socket) {
      throw new BluetoothPrintError(
        ErrorCode.DEVICE_DISCONNECTED,
        'TCP printer is not connected. Call connect() first.'
      );
    }

    const data = new Uint8Array(buffer);
    if (data.length === 0) {
      return;
    }

    const chunkSize = options?.chunkSize ?? this.defaultChunkSize;
    const delay = options?.delay ?? this.defaultDelay;
    const retries = options?.retries ?? 3;

    for (let i = 0; i < data.length; i += chunkSize) {
      const chunk = data.slice(i, i + chunkSize);
      let attempt = 0;

      while (attempt <= retries) {
        try {
          await socket.write(chunk);
          options?.onProgress?.(Math.min(i + chunk.length, data.length), data.length);
          break;
        } catch (error) {
          attempt++;
          if (attempt > retries) {
            throw new BluetoothPrintError(
              ErrorCode.WRITE_FAILED,
              `Failed to write TCP chunk at offset ${i}`,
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
   * Close all active TCP sockets and clear listeners.
   */
  destroy(): void {
    for (const [deviceId, socket] of this.sockets) {
      void socket.close().catch(error => {
        this.logger.warn(`Error closing TCP socket ${deviceId} during destroy:`, error);
      });
    }
    this.sockets.clear();
    super.destroy();
  }
}

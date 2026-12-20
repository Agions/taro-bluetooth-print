/**
 * Local Agent Adapter
 * Implements IPrinterAdapter over WebSocket to bridge PC browsers (including
 * Safari/Firefox and restricted enterprise environments) with a local Node.js
 * print agent that accesses OS print drivers, USB, serial, or LAN TCP 9100 printers.
 *
 * Zero external dependencies and safe in non-browser runtimes.
 */

import { IAdapterOptions, PrinterState } from '@/types';
import { BaseAdapter } from './BaseAdapter';
import { normalizeError } from '@/utils/normalizeError';
import { BluetoothPrintError, ErrorCode } from '@/errors/BaseError';

/** Minimal WebSocket shape compatible with browsers, Electron, and custom polyfills. */
export interface WebSocketLike {
  readonly readyState: number;
  onopen: ((event: unknown) => void) | null;
  onclose: ((event: unknown) => void) | null;
  onerror: ((event: unknown) => void) | null;
  onmessage: ((event: { data: unknown }) => void) | null;
  send(data: string | ArrayBuffer | Uint8Array): void;
  close(code?: number, reason?: string): void;
}

export interface LocalAgentPrinterInfo {
  deviceId: string;
  name: string;
  type?: 'system' | 'usb' | 'serial' | 'tcp' | 'bluetooth';
  online?: boolean;
}

export interface LocalAgentAdapterOptions {
  /** WebSocket endpoint of the local print agent (default: 'ws://127.0.0.1:9101') */
  wsUrl?: string;
  /** Optional connection timeout in ms (default: 5000) */
  connectTimeoutMs?: number;
  /** Optional request timeout in ms (default: 15000) */
  requestTimeoutMs?: number;
  /** Optional custom WebSocket constructor/factory (for Node.js or unit tests) */
  webSocketFactory?: (url: string) => WebSocketLike;
}

interface PendingRequest {
  resolve: (value: unknown) => void;
  reject: (reason: Error) => void;
  timer: ReturnType<typeof setTimeout>;
}

const WS_OPEN = 1;

const B64_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

function bytesToBase64(bytes: Uint8Array): string {
  let result = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const b1 = bytes[i] ?? 0;
    const b2 = i + 1 < bytes.length ? (bytes[i + 1] ?? 0) : 0;
    const b3 = i + 2 < bytes.length ? (bytes[i + 2] ?? 0) : 0;
    result += B64_CHARS[b1 >> 2];
    result += B64_CHARS[((b1 & 3) << 4) | (b2 >> 4)];
    result += i + 1 < bytes.length ? B64_CHARS[((b2 & 15) << 2) | (b3 >> 6)] : '=';
    result += i + 2 < bytes.length ? B64_CHARS[b3 & 63] : '=';
  }
  return result;
}

/**
 * Local print agent WebSocket adapter.
 *
 * Protocol (JSON text frames):
 * - Request:  `{ id, action: 'listPrinters' | 'connect' | 'disconnect' | 'print', deviceId?, data? }`
 * - Response: `{ id, ok: boolean, data?: unknown, error?: string }`
 */
export class LocalAgentAdapter extends BaseAdapter {
  private readonly wsUrl: string;
  private readonly connectTimeoutMs: number;
  private readonly requestTimeoutMs: number;
  private readonly webSocketFactory?: (url: string) => WebSocketLike;

  private socket: WebSocketLike | null = null;
  private activeDeviceId: string | null = null;
  private reqCounter = 0;
  private readonly pending = new Map<string, PendingRequest>();

  constructor(options: LocalAgentAdapterOptions = {}) {
    super();
    this.wsUrl = options.wsUrl ?? 'ws://127.0.0.1:9101';
    this.connectTimeoutMs = options.connectTimeoutMs ?? 5000;
    this.requestTimeoutMs = options.requestTimeoutMs ?? 15000;
    this.webSocketFactory = options.webSocketFactory;
  }

  /**
   * Check whether a WebSocket client implementation is available in this runtime.
   */
  static isSupported(): boolean {
    return typeof (globalThis as { WebSocket?: unknown }).WebSocket === 'function';
  }

  /**
   * Discover printers exposed by the local print agent.
   */
  async listPrinters(): Promise<LocalAgentPrinterInfo[]> {
    await this.ensureSocketOpen();
    const res = await this.sendRequest('listPrinters');
    return Array.isArray(res) ? (res as LocalAgentPrinterInfo[]) : [];
  }

  /**
   * Connect to the local print agent and select the target printer.
   */
  async connect(deviceId: string): Promise<void> {
    this.validateDeviceId(deviceId);
    this.updateState(PrinterState.CONNECTING);

    try {
      await this.ensureSocketOpen();
      await this.sendRequest('connect', { deviceId });
      this.activeDeviceId = deviceId;
      this.updateState(PrinterState.CONNECTED);
      this.logger.info('Connected to local print agent printer:', deviceId);
    } catch (error) {
      this.updateState(PrinterState.DISCONNECTED);
      if (error instanceof BluetoothPrintError) {
        throw error;
      }
      throw new BluetoothPrintError(
        ErrorCode.CONNECTION_FAILED,
        `Failed to connect printer "${deviceId}" via local agent (${this.wsUrl})`,
        normalizeError(error)
      );
    }
  }

  /**
   * Disconnect the target printer from the local print agent.
   */
  async disconnect(deviceId: string): Promise<void> {
    this.validateDeviceId(deviceId);
    this.updateState(PrinterState.DISCONNECTING);

    try {
      if (this.socket && this.socket.readyState === WS_OPEN) {
        await this.sendRequest('disconnect', { deviceId });
      }
    } catch (error) {
      this.logger.warn('Error disconnecting local agent printer:', error);
    } finally {
      if (this.activeDeviceId === deviceId) {
        this.activeDeviceId = null;
      }
      this.cleanupDevice(deviceId);
      this.updateState(PrinterState.DISCONNECTED);
    }
  }

  /**
   * Send raw print data to the connected printer through the local print agent.
   */
  async write(deviceId: string, buffer: ArrayBuffer, options?: IAdapterOptions): Promise<void> {
    this.validateDeviceId(deviceId);
    this.validateBuffer(buffer);

    if (!this.socket || this.socket.readyState !== WS_OPEN || this.activeDeviceId !== deviceId) {
      throw new BluetoothPrintError(
        ErrorCode.DEVICE_DISCONNECTED,
        'Local agent printer is not connected. Call connect() first.'
      );
    }

    const bytes = new Uint8Array(buffer);
    if (bytes.length === 0) {
      return;
    }

    try {
      await this.sendRequest('print', {
        deviceId,
        data: bytesToBase64(bytes),
        encoding: 'base64',
      });
      options?.onProgress?.(bytes.length, bytes.length);
    } catch (error) {
      throw new BluetoothPrintError(
        ErrorCode.WRITE_FAILED,
        `Failed to send print data via local agent (${this.wsUrl})`,
        normalizeError(error)
      );
    }
  }

  /**
   * Close WebSocket connection and reject all pending requests.
   */
  destroy(): void {
    this.rejectAllPending(new Error('LocalAgentAdapter destroyed'));
    if (this.socket) {
      try {
        this.socket.close();
      } catch (error) {
        this.logger.warn('Error closing WebSocket:', error);
      }
      this.socket = null;
    }
    this.activeDeviceId = null;
    super.destroy();
  }

  private async ensureSocketOpen(): Promise<void> {
    if (this.socket && this.socket.readyState === WS_OPEN) {
      return;
    }

    const socket = this.createSocket(this.wsUrl);
    this.socket = socket;

    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => {
        socket.close();
        reject(
          new BluetoothPrintError(
            ErrorCode.CONNECTION_TIMEOUT,
            `Timed out connecting to local print agent at ${this.wsUrl}. Please make sure the local agent service is running.`
          )
        );
      }, this.connectTimeoutMs);

      socket.onopen = () => {
        clearTimeout(timer);
        resolve();
      };

      socket.onerror = () => {
        clearTimeout(timer);
        reject(
          new BluetoothPrintError(
            ErrorCode.CONNECTION_FAILED,
            `Cannot connect to local print agent at ${this.wsUrl}. Please verify the agent is running and port is open.`
          )
        );
      };

      socket.onclose = () => {
        clearTimeout(timer);
        this.rejectAllPending(new Error('Local print agent WebSocket closed'));
        if (this.activeDeviceId) {
          this.activeDeviceId = null;
          this.updateState(PrinterState.DISCONNECTED);
        }
      };

      socket.onmessage = event => {
        this.handleMessage(event.data);
      };
    });
  }

  private createSocket(url: string): WebSocketLike {
    if (this.webSocketFactory) {
      return this.webSocketFactory(url);
    }
    const WsCtor = (globalThis as { WebSocket?: new (u: string) => WebSocketLike }).WebSocket;
    if (typeof WsCtor !== 'function') {
      throw new BluetoothPrintError(
        ErrorCode.PLATFORM_NOT_SUPPORTED,
        'WebSocket is not available in this runtime. Provide options.webSocketFactory.'
      );
    }
    return new WsCtor(url);
  }

  private sendRequest(action: string, payload: Record<string, unknown> = {}): Promise<unknown> {
    if (!this.socket || this.socket.readyState !== WS_OPEN) {
      return Promise.reject(
        new BluetoothPrintError(
          ErrorCode.DEVICE_DISCONNECTED,
          'Local print agent WebSocket is not open.'
        )
      );
    }

    const id = `req_${++this.reqCounter}`;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(
          new BluetoothPrintError(
            ErrorCode.CONNECTION_TIMEOUT,
            `Local print agent request "${action}" timed out.`
          )
        );
      }, this.requestTimeoutMs);

      this.pending.set(id, { resolve, reject, timer });
      this.socket!.send(JSON.stringify({ id, action, ...payload }));
    });
  }

  private handleMessage(raw: unknown): void {
    if (typeof raw !== 'string') {
      return;
    }
    try {
      const msg = JSON.parse(raw) as {
        id?: string;
        ok?: boolean;
        data?: unknown;
        error?: string;
      };
      if (!msg.id) {
        return;
      }
      const pending = this.pending.get(msg.id);
      if (!pending) {
        return;
      }
      clearTimeout(pending.timer);
      this.pending.delete(msg.id);
      if (msg.ok) {
        pending.resolve(msg.data);
      } else {
        pending.reject(new Error(msg.error || 'Local print agent returned an error'));
      }
    } catch (error) {
      this.logger.warn('Failed to parse local agent message:', error);
    }
  }

  private rejectAllPending(error: Error): void {
    for (const [id, pending] of this.pending) {
      clearTimeout(pending.timer);
      pending.reject(error);
      this.pending.delete(id);
    }
  }
}

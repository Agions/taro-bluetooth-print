import { describe, it, expect, vi, afterEach } from 'vitest';
import {
  AdapterFactory,
  WebSerialAdapter,
  WebUSBAdapter,
  LocalAgentAdapter,
  DesktopTcpAdapter,
  type WebSocketLike,
} from '@/adapters';
import { PlatformType } from '@/utils/platform';
import { BluetoothPrintError, ErrorCode, getRecoveryHint } from '@/errors/BaseError';

describe('AdapterFactory registry', () => {
  afterEach(() => {
    AdapterFactory.unregister('custom-test');
  });

  it('keeps built-in mini-program and PC adapters registered', () => {
    const names = AdapterFactory.listRegistered();
    expect(names).toContain(PlatformType.WECHAT);
    expect(names).toContain(PlatformType.ALIPAY);
    expect(names).toContain(PlatformType.BAIDU);
    expect(names).toContain(PlatformType.BYTEDANCE);
    expect(names).toContain(PlatformType.QQ);
    expect(names).toContain(PlatformType.WEB);
    expect(names).toContain('react-native');
    expect(names).toContain('web-bluetooth');
    expect(names).toContain('web-serial');
    expect(names).toContain('web-usb');
    expect(names).toContain('local-agent');
    expect(names).toContain('desktop-tcp');
  });

  it('supports registering and creating a custom adapter by name', () => {
    const mockAdapter = {
      connect: vi.fn().mockResolvedValue(undefined),
      disconnect: vi.fn().mockResolvedValue(undefined),
      write: vi.fn().mockResolvedValue(undefined),
    };
    AdapterFactory.register('custom-test', () => mockAdapter, () => true);

    const created = AdapterFactory.createByName('custom-test');
    expect(created).toBe(mockAdapter);
  });
});

describe('WebSerialAdapter', () => {
  afterEach(() => {
    delete (globalThis as Record<string, unknown>).navigator;
  });

  it('reports unsupported when navigator.serial is absent', () => {
    expect(WebSerialAdapter.isSupported()).toBe(false);
  });

  it('requests, connects, writes, and disconnects a serial port', async () => {
    const write = vi.fn().mockResolvedValue(undefined);
    const releaseLock = vi.fn();
    const open = vi.fn().mockResolvedValue(undefined);
    const close = vi.fn().mockResolvedValue(undefined);

    (globalThis as Record<string, unknown>).navigator = {
      serial: {
        requestPort: vi.fn().mockResolvedValue({
          open,
          close,
          writable: { getWriter: () => ({ write, releaseLock }) },
          getInfo: () => ({ usbVendorId: 0x0483, usbProductId: 0x5743 }),
        }),
      },
    };

    const adapter = new WebSerialAdapter({ defaultChunkSize: 2, defaultDelay: 0 });
    expect(WebSerialAdapter.isSupported()).toBe(true);

    const { deviceId } = await adapter.requestPort();
    await adapter.connect(deviceId);
    expect(open).toHaveBeenCalledWith({
      baudRate: 9600,
      dataBits: 8,
      stopBits: 1,
      parity: 'none',
    });

    const payload = new Uint8Array([1, 2, 3, 4, 5]);
    const onProgress = vi.fn();
    await adapter.write(deviceId, payload.buffer, { onProgress });
    expect(write).toHaveBeenCalledTimes(3);
    expect(onProgress).toHaveBeenLastCalledWith(5, 5);

    await adapter.disconnect(deviceId);
    expect(releaseLock).toHaveBeenCalledTimes(1);
    expect(close).toHaveBeenCalledTimes(1);
  });
});

describe('WebUSBAdapter', () => {
  afterEach(() => {
    delete (globalThis as Record<string, unknown>).navigator;
  });

  it('requests, connects, writes via bulk OUT endpoint, and disconnects', async () => {
    const transferOut = vi.fn().mockResolvedValue({ status: 'ok', bytesWritten: 4 });
    const claimInterface = vi.fn().mockResolvedValue(undefined);
    const releaseInterface = vi.fn().mockResolvedValue(undefined);
    const close = vi.fn().mockResolvedValue(undefined);
    const device = {
      vendorId: 0x04b8,
      productId: 0x0e15,
      serialNumber: 'SN123',
      opened: false,
      configuration: {
        configurationValue: 1,
        interfaces: [
          {
            interfaceNumber: 0,
            alternate: {
              interfaceClass: 7,
              endpoints: [{ endpointNumber: 1, direction: 'out' as const, type: 'bulk' }],
            },
          },
        ],
      },
      open: vi.fn().mockImplementation(async () => {
        device.opened = true;
      }),
      close: close.mockImplementation(async () => {
        device.opened = false;
      }),
      selectConfiguration: vi.fn().mockResolvedValue(undefined),
      claimInterface,
      releaseInterface,
      transferOut,
    };

    (globalThis as Record<string, unknown>).navigator = {
      usb: { requestDevice: vi.fn().mockResolvedValue(device) },
    };

    const adapter = new WebUSBAdapter({ defaultChunkSize: 4, defaultDelay: 0 });
    const { deviceId } = await adapter.requestDevice();
    await adapter.connect(deviceId);
    expect(claimInterface).toHaveBeenCalledWith(0);

    await adapter.write(deviceId, new Uint8Array([0x1b, 0x40, 0x0a, 0x0d]).buffer);
    expect(transferOut).toHaveBeenCalledTimes(1);

    await adapter.disconnect(deviceId);
    expect(releaseInterface).toHaveBeenCalledWith(0);
    expect(close).toHaveBeenCalledTimes(1);
  });
});

describe('LocalAgentAdapter', () => {
  it('connects, lists printers, prints base64 payload, and disconnects over WebSocket', async () => {
    const sent: Array<Record<string, unknown>> = [];
    let socket!: WebSocketLike;

    const adapter = new LocalAgentAdapter({
      wsUrl: 'ws://127.0.0.1:9101',
      webSocketFactory: () => {
        socket = {
          readyState: 1,
          onopen: null,
          onclose: null,
          onerror: null,
          onmessage: null,
          send(data) {
            const parsed = JSON.parse(String(data)) as Record<string, unknown>;
            sent.push(parsed);
            const id = String(parsed.id);
            const action = String(parsed.action);
            queueMicrotask(() => {
              const payload =
                action === 'listPrinters'
                  ? [{ deviceId: 'sys-1', name: 'POS-80', type: 'system', online: true }]
                  : { accepted: true };
              socket.onmessage?.({ data: JSON.stringify({ id, ok: true, data: payload }) });
            });
          },
          close: vi.fn(),
        };
        queueMicrotask(() => socket.onopen?.({}));
        return socket;
      },
    });

    const printers = await adapter.listPrinters();
    expect(printers).toHaveLength(1);
    expect(printers[0].name).toBe('POS-80');

    await adapter.connect('sys-1');
    await adapter.write('sys-1', new Uint8Array([0x1b, 0x40]).buffer);
    expect(sent.some(m => m.action === 'print' && m.encoding === 'base64')).toBe(true);

    await adapter.disconnect('sys-1');
    expect(sent.some(m => m.action === 'disconnect')).toBe(true);
  });
});

describe('DesktopTcpAdapter', () => {
  afterEach(() => {
    delete (globalThis as Record<string, unknown>).__PRINTER_TCP_BRIDGE__;
  });

  it('connects, writes chunks with progress, and disconnects via injected socketFactory', async () => {
    const connect = vi.fn().mockResolvedValue(undefined);
    const write = vi.fn().mockResolvedValue(undefined);
    const close = vi.fn().mockResolvedValue(undefined);

    const adapter = new DesktopTcpAdapter({
      socketFactory: () => ({ connect, write, close }),
      defaultChunkSize: 2,
      defaultDelay: 0,
    });

    await adapter.connect('192.168.1.100:9100');
    expect(connect).toHaveBeenCalledWith('192.168.1.100', 9100);

    const onProgress = vi.fn();
    await adapter.write('192.168.1.100:9100', new Uint8Array([1, 2, 3, 4, 5]).buffer, {
      onProgress,
    });
    expect(write).toHaveBeenCalledTimes(3);
    expect(onProgress).toHaveBeenLastCalledWith(5, 5);

    await adapter.disconnect('192.168.1.100:9100');
    expect(close).toHaveBeenCalledTimes(1);
  });

  it('detects global __PRINTER_TCP_BRIDGE__ when present', () => {
    expect(DesktopTcpAdapter.isSupported()).toBe(false);
    (globalThis as Record<string, unknown>).__PRINTER_TCP_BRIDGE__ = {
      createSocket: () => ({
        connect: vi.fn(),
        write: vi.fn(),
        close: vi.fn(),
      }),
    };
    expect(DesktopTcpAdapter.isSupported()).toBe(true);
  });
});

describe('BluetoothPrintError recoveryHint', () => {
  it('attaches actionable default recoveryHint and allows overrides', () => {
    const err = new BluetoothPrintError(ErrorCode.PLATFORM_NOT_SUPPORTED, 'Not supported');
    expect(err.recoveryHint).toBe(getRecoveryHint(ErrorCode.PLATFORM_NOT_SUPPORTED));
    expect(err.toString()).toContain('Hint:');

    const custom = new BluetoothPrintError(
      ErrorCode.CONNECTION_FAILED,
      'Failed',
      undefined,
      '自定义修复建议'
    );
    expect(custom.recoveryHint).toBe('自定义修复建议');
    expect((custom.toJSON() as { recoveryHint?: string }).recoveryHint).toBe('自定义修复建议');
  });
});

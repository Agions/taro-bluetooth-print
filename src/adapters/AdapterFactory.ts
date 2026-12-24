/**
 * Adapter Factory
 *
 * Creates and returns the appropriate adapter based on the detected platform
 */

import { IPrinterAdapter } from '@/types';
import { TaroAdapter } from './TaroAdapter';
import { AlipayAdapter } from './AlipayAdapter';
import { BaiduAdapter } from './BaiduAdapter';
import { ByteDanceAdapter } from './ByteDanceAdapter';
import { QQAdapter } from './QQAdapter';
import { WebBluetoothAdapter } from './WebBluetoothAdapter';
import { WebSerialAdapter } from './WebSerialAdapter';
import { WebUSBAdapter } from './WebUSBAdapter';
import { LocalAgentAdapter } from './LocalAgentAdapter';
import { DesktopTcpAdapter } from './DesktopTcpAdapter';
import { PlatformType, detectPlatform } from '@/utils/platform';
import { BluetoothPrintError, ErrorCode } from '@/errors/BaseError';

/**
 * Factory entry for a registered adapter
 */
export interface AdapterRegistryEntry {
  /** Unique adapter name (e.g. 'wechat', 'web-bluetooth', 'web-serial', 'local-agent') */
  name: string;
  /** Creates a fresh adapter instance */
  create: () => IPrinterAdapter;
  /** Optional runtime availability check */
  isAvailable?: () => boolean;
}

/**
 * Adapter factory & registry class
 *
 * Preserves 100% backward compatibility with `AdapterFactory.create()` and
 * `AdapterFactory.createForPlatform(platform)` while allowing PC/desktop/custom
 * adapters to be registered at runtime without coupling to platform packages.
 */
export class AdapterFactory {
  private static readonly registry = new Map<string, AdapterRegistryEntry>();

  /**
   * Register a custom or platform adapter by name.
   */
  static register(name: string, create: () => IPrinterAdapter, isAvailable?: () => boolean): void {
    this.registry.set(name, { name, create, isAvailable });
  }

  /**
   * Remove a previously registered adapter by name.
   */
  static unregister(name: string): boolean {
    return this.registry.delete(name);
  }

  /**
   * List all registered adapter names.
   */
  static listRegistered(): string[] {
    return Array.from(this.registry.keys());
  }

  /**
   * Create an adapter by its registered name.
   */
  static createByName(name: string): IPrinterAdapter {
    const entry = this.registry.get(name);
    if (!entry) {
      throw new BluetoothPrintError(
        ErrorCode.PLATFORM_NOT_SUPPORTED,
        `Adapter "${name}" is not registered.`
      );
    }
    if (entry.isAvailable && !entry.isAvailable()) {
      throw new BluetoothPrintError(
        ErrorCode.PLATFORM_NOT_SUPPORTED,
        `Adapter "${name}" is not supported in the current runtime environment.`
      );
    }
    return entry.create();
  }

  /**
   * Creates an adapter instance based on the detected platform
   *
   * @returns An instance of the appropriate adapter for the current platform
   * @throws BluetoothPrintError if the platform is not supported
   */
  static create(): IPrinterAdapter {
    return this.createForPlatform(detectPlatform());
  }

  /**
   * Creates an adapter instance for a specific platform
   *
   * @param platform - The platform type to create an adapter for
   * @returns An instance of the appropriate adapter for the specified platform
   * @throws BluetoothPrintError if the platform is not supported
   */
  static createForPlatform(platform: PlatformType): IPrinterAdapter {
    const registered = this.registry.get(platform);
    if (registered) {
      if (registered.isAvailable && !registered.isAvailable()) {
        if (platform === PlatformType.WEB) {
          throw new BluetoothPrintError(
            ErrorCode.PLATFORM_NOT_SUPPORTED,
            'Web Bluetooth API is not supported in this browser. Please use a supported browser (Chrome, Edge, Opera).'
          );
        }
        throw new BluetoothPrintError(
          ErrorCode.PLATFORM_NOT_SUPPORTED,
          `Platform ${platform} is not supported in the current environment.`
        );
      }
      return registered.create();
    }

    switch (platform) {
      case PlatformType.WECHAT:
        return new TaroAdapter();
      case PlatformType.ALIPAY:
        return new AlipayAdapter();
      case PlatformType.BAIDU:
        return new BaiduAdapter();
      case PlatformType.BYTEDANCE:
        return new ByteDanceAdapter();
      case PlatformType.QQ:
        return new QQAdapter();
      case PlatformType.WEB:
        if (WebBluetoothAdapter.isSupported()) {
          return new WebBluetoothAdapter();
        }
        throw new BluetoothPrintError(
          ErrorCode.PLATFORM_NOT_SUPPORTED,
          'Web Bluetooth API is not supported in this browser. Please use a supported browser (Chrome, Edge, Opera).'
        );
      default:
        throw new BluetoothPrintError(
          ErrorCode.PLATFORM_NOT_SUPPORTED,
          `Platform ${platform} is not supported. Please use a supported mini-program or PC platform.`
        );
    }
  }
}

// Default built-in registrations (zero side effects; lazy instantiation only)
AdapterFactory.register(PlatformType.WECHAT, () => new TaroAdapter());
AdapterFactory.register(PlatformType.ALIPAY, () => new AlipayAdapter());
AdapterFactory.register(PlatformType.BAIDU, () => new BaiduAdapter());
AdapterFactory.register(PlatformType.BYTEDANCE, () => new ByteDanceAdapter());
AdapterFactory.register(PlatformType.QQ, () => new QQAdapter());
AdapterFactory.register(
  PlatformType.WEB,
  () => new WebBluetoothAdapter(),
  () => WebBluetoothAdapter.isSupported()
);
AdapterFactory.register(
  'react-native',
  () => {
    throw new BluetoothPrintError(
      ErrorCode.INVALID_CONFIGURATION,
      'ReactNativeAdapter requires a bleManager instance. Instantiate new ReactNativeAdapter({ bleManager }) or register a factory via AdapterFactory.register().'
    );
  },
  () => false
);
AdapterFactory.register(
  'web-bluetooth',
  () => new WebBluetoothAdapter(),
  () => WebBluetoothAdapter.isSupported()
);
AdapterFactory.register(
  'web-serial',
  () => new WebSerialAdapter(),
  () => WebSerialAdapter.isSupported()
);
AdapterFactory.register(
  'web-usb',
  () => new WebUSBAdapter(),
  () => WebUSBAdapter.isSupported()
);
AdapterFactory.register(
  'local-agent',
  () => new LocalAgentAdapter(),
  () => LocalAgentAdapter.isSupported()
);
AdapterFactory.register(
  'desktop-tcp',
  () => new DesktopTcpAdapter(),
  () => DesktopTcpAdapter.isSupported()
);

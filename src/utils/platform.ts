/**
 * Platform detection utilities
 *
 * Provides functions to detect the current platform and environment
 */

// Declare global objects for TypeScript
declare const wx: unknown;
declare const my: unknown;
declare const swan: unknown;
declare const tt: unknown;
declare const qq: unknown;
declare const window: unknown;

/**
 * Supported platform types
 */
export enum PlatformType {
  /** WeChat Mini Program */
  WECHAT = 'wechat',
  /** Alipay Mini Program */
  ALIPAY = 'alipay',
  /** Baidu Smart Program */
  BAIDU = 'baidu',
  /** ByteDance Mini Program (Douyin, Toutiao) */
  BYTEDANCE = 'bytedance',
  /** QQ Mini Program */
  QQ = 'qq',
  /** Web platform */
  WEB = 'web',
  /** Unknown platform */
  UNKNOWN = 'unknown',
}

/**
 * Type guard for objects with request method
 */
function hasRequestMethod(obj: unknown): obj is { request: unknown } {
  return typeof obj === 'object' && obj !== null && 'request' in obj;
}

/**
 * Type guard for window objects with navigator
 */
function isWindowWithNavigator(obj: unknown): obj is { navigator: unknown } {
  return typeof obj === 'object' && obj !== null && 'navigator' in obj;
}

/**
 * Detects the current platform
 *
 * @returns The detected platform type
 */
export function detectPlatform(): PlatformType {
  if (typeof wx !== 'undefined' && hasRequestMethod(wx)) {
    return PlatformType.WECHAT;
  }
  if (typeof my !== 'undefined' && hasRequestMethod(my)) {
    return PlatformType.ALIPAY;
  }
  if (typeof swan !== 'undefined' && hasRequestMethod(swan)) {
    return PlatformType.BAIDU;
  }
  if (typeof tt !== 'undefined' && hasRequestMethod(tt)) {
    return PlatformType.BYTEDANCE;
  }
  if (typeof qq !== 'undefined' && hasRequestMethod(qq)) {
    return PlatformType.QQ;
  }
  if (typeof window !== 'undefined' && isWindowWithNavigator(window)) {
    return PlatformType.WEB;
  }
  return PlatformType.UNKNOWN;
}

/**
 * Gets the platform-specific global object
 *
 * @returns The platform-specific global object or null if unknown
 */
export function getPlatformGlobal(): unknown {
  switch (detectPlatform()) {
    case PlatformType.WECHAT:
      return wx;
    case PlatformType.ALIPAY:
      return my;
    case PlatformType.BAIDU:
      return swan;
    case PlatformType.BYTEDANCE:
      return tt;
    case PlatformType.QQ:
      return qq;
    case PlatformType.WEB:
      return window;
    default:
      return null;
  }
}

/**
 * Checks if the current platform is supported
 *
 * @returns True if the platform is supported (mini-programs and Web), false otherwise
 */
export function isPlatformSupported(): boolean {
  const platform = detectPlatform();
  return platform !== PlatformType.UNKNOWN;
}

/**
 * Capability probe result for a specific transport or runtime feature
 */
export interface CapabilityStatus {
  /** Whether the capability is available in the current runtime */
  supported: boolean;
  /** Human-readable reason when unsupported (for UX guidance) */
  reason?: string;
}

/**
 * Runtime transport capabilities snapshot for dual-end (Mini Program + PC) adaptation
 */
export interface PlatformCapabilities {
  /** Detected platform type */
  platform: PlatformType;
  /** Whether running inside a secure browser context (HTTPS or localhost) */
  secureContext: boolean;
  /** Mini-program BLE (WeChat / Alipay / Baidu / ByteDance / QQ) */
  miniProgramBle: CapabilityStatus;
  /** Web Bluetooth API (Chrome / Edge / Opera / Electron renderer) */
  webBluetooth: CapabilityStatus;
  /** Web Serial API (PC browsers for USB-serial / Bluetooth SPP printers) */
  webSerial: CapabilityStatus;
  /** WebUSB API (PC browsers for driverless USB thermal printers) */
  webUsb: CapabilityStatus;
  /** WebSocket client (for connecting to a local Node.js print agent) */
  webSocket: CapabilityStatus;
  /** Electron renderer/main runtime detected */
  electron: boolean;
  /** Tauri runtime detected */
  tauri: boolean;
  /** Node.js runtime detected */
  node: boolean;
}

function getNavigatorLike(): Record<string, unknown> | undefined {
  const g = globalThis as Record<string, unknown>;
  const win = g.window as Record<string, unknown> | undefined;
  const nav = (win?.navigator ?? g.navigator) as Record<string, unknown> | undefined;
  return nav && typeof nav === 'object' ? nav : undefined;
}

function isSecureContextLike(): boolean {
  const g = globalThis as Record<string, unknown>;
  if (typeof g.isSecureContext === 'boolean') {
    return g.isSecureContext;
  }
  const win = g.window as Record<string, unknown> | undefined;
  if (win && typeof win.isSecureContext === 'boolean') {
    return win.isSecureContext;
  }
  return true;
}

function isElectronRuntime(): boolean {
  const g = globalThis as Record<string, unknown>;
  const proc = g.process as { versions?: Record<string, unknown> } | undefined;
  if (proc?.versions?.electron) {
    return true;
  }
  const nav = getNavigatorLike();
  return typeof nav?.userAgent === 'string' && nav.userAgent.includes('Electron');
}

function isTauriRuntime(): boolean {
  const g = globalThis as Record<string, unknown>;
  return typeof g.__TAURI__ === 'object' && g.__TAURI__ !== null;
}

function isNodeRuntime(): boolean {
  const g = globalThis as Record<string, unknown>;
  const proc = g.process as { versions?: Record<string, unknown> } | undefined;
  return typeof proc?.versions?.node === 'string';
}

/**
 * Detects available runtime and transport capabilities for Mini Program and PC environments.
 * Safe to call in any runtime (never throws or accesses missing globals directly).
 */
export function detectCapabilities(): PlatformCapabilities {
  const platform = detectPlatform();
  const isMiniProgram =
    platform === PlatformType.WECHAT ||
    platform === PlatformType.ALIPAY ||
    platform === PlatformType.BAIDU ||
    platform === PlatformType.BYTEDANCE ||
    platform === PlatformType.QQ;

  const nav = getNavigatorLike();
  const secureContext = isSecureContextLike();
  const electron = isElectronRuntime();
  const tauri = isTauriRuntime();
  const node = isNodeRuntime();

  const bt = nav?.bluetooth as { requestDevice?: unknown } | undefined;
  const webBluetoothSupported = typeof bt?.requestDevice === 'function';
  const serial = nav?.serial as { requestPort?: unknown } | undefined;
  const webSerialSupported = typeof serial?.requestPort === 'function';
  const usb = nav?.usb as { requestDevice?: unknown } | undefined;
  const webUsbSupported = typeof usb?.requestDevice === 'function';
  const hasWebSocket = typeof (globalThis as Record<string, unknown>).WebSocket === 'function';

  return {
    platform,
    secureContext,
    miniProgramBle: isMiniProgram
      ? { supported: true }
      : { supported: false, reason: '当前运行环境不是小程序' },
    webBluetooth: webBluetoothSupported
      ? { supported: true }
      : {
          supported: false,
          reason: secureContext
            ? '当前浏览器不支持 Web Bluetooth API（请使用 Chrome/Edge/Opera）'
            : 'Web Bluetooth 需要 HTTPS 或 localhost 安全上下文',
        },
    webSerial: webSerialSupported
      ? { supported: true }
      : {
          supported: false,
          reason: secureContext
            ? '当前浏览器不支持 Web Serial API（请使用 Chrome/Edge）'
            : 'Web Serial 需要 HTTPS 或 localhost 安全上下文',
        },
    webUsb: webUsbSupported
      ? { supported: true }
      : {
          supported: false,
          reason: secureContext
            ? '当前浏览器不支持 WebUSB API（请使用 Chrome/Edge）'
            : 'WebUSB 需要 HTTPS 或 localhost 安全上下文',
        },
    webSocket: hasWebSocket
      ? { supported: true }
      : { supported: false, reason: '当前运行环境缺少 WebSocket 支持' },
    electron,
    tauri,
    node,
  };
}

/**
 * Gets the platform name as a human-readable string
 *
 * @returns The platform name
 */
export function getPlatformName(): string {
  switch (detectPlatform()) {
    case PlatformType.WECHAT:
      return '微信小程序';
    case PlatformType.ALIPAY:
      return '支付宝小程序';
    case PlatformType.BAIDU:
      return '百度小程序';
    case PlatformType.BYTEDANCE:
      return '字节跳动小程序';
    case PlatformType.QQ:
      return 'QQ小程序';
    case PlatformType.WEB:
      return 'Web平台';
    default:
      return '未知平台';
  }
}

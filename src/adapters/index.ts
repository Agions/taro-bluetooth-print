/**
 * Adapters barrel export
 */

export { BaseAdapter, MiniProgramAdapter } from './BaseAdapter';
export type {
  MiniProgramBLEApi,
  ServiceInfo,
  BLECharacteristic,
  BLECharacteristicProperties,
} from './BaseAdapter';
export { TaroAdapter } from './TaroAdapter';
export { AlipayAdapter } from './AlipayAdapter';
export { BaiduAdapter } from './BaiduAdapter';
export { ByteDanceAdapter } from './ByteDanceAdapter';
export { QQAdapter } from './QQAdapter';
export { ReactNativeAdapter } from './ReactNativeAdapter';
export { WebBluetoothAdapter } from './WebBluetoothAdapter';
export { WebSerialAdapter } from './WebSerialAdapter';
export type {
  SerialPortLike,
  WebSerialRequestOptions,
  WebSerialAdapterOptions,
} from './WebSerialAdapter';
export { WebUSBAdapter } from './WebUSBAdapter';
export type { USBDeviceLike, WebUSBRequestOptions, WebUSBAdapterOptions } from './WebUSBAdapter';
export { LocalAgentAdapter } from './LocalAgentAdapter';
export type {
  WebSocketLike,
  LocalAgentPrinterInfo,
  LocalAgentAdapterOptions,
} from './LocalAgentAdapter';
export { DesktopTcpAdapter } from './DesktopTcpAdapter';
export type {
  TcpSocketLike,
  TcpSocketFactory,
  DesktopTcpAdapterOptions,
} from './DesktopTcpAdapter';
export { AdapterFactory } from './AdapterFactory';
export type { AdapterRegistryEntry } from './AdapterFactory';

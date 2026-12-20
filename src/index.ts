/**
 * Taro Bluetooth Print Library
 * 轻量级、高性能的蓝牙打印库
 *
 * @packageDocumentation
 */

// Core classes
export { BluetoothPrinter } from './core/BluetoothPrinter';
export type { PrinterEvents, JobResult } from './core/BluetoothPrinter';
export { EventEmitter } from './core/EventEmitter';

// Drivers - 打印机驱动
export * from './drivers';

// Adapters - 平台适配器
export { TaroAdapter } from './adapters/TaroAdapter';
export { AlipayAdapter } from './adapters/AlipayAdapter';
export { BaiduAdapter } from './adapters/BaiduAdapter';
export { ByteDanceAdapter } from './adapters/ByteDanceAdapter';
export { QQAdapter } from './adapters/QQAdapter';
export { ReactNativeAdapter } from './adapters/ReactNativeAdapter';
export { WebBluetoothAdapter } from './adapters/WebBluetoothAdapter';
export { WebSerialAdapter } from './adapters/WebSerialAdapter';
export { WebUSBAdapter } from './adapters/WebUSBAdapter';
export { LocalAgentAdapter } from './adapters/LocalAgentAdapter';
export { DesktopTcpAdapter } from './adapters/DesktopTcpAdapter';
export { AdapterFactory } from './adapters/AdapterFactory';
export type { AdapterRegistryEntry } from './adapters/AdapterFactory';
export { BaseAdapter } from './adapters/BaseAdapter';
export type { WebBluetoothRequestOptions } from './adapters/WebBluetoothAdapter';
export type {
  SerialPortLike,
  WebSerialRequestOptions,
  WebSerialAdapterOptions,
} from './adapters/WebSerialAdapter';
export type {
  USBDeviceLike,
  WebUSBRequestOptions,
  WebUSBAdapterOptions,
} from './adapters/WebUSBAdapter';
export type {
  WebSocketLike,
  LocalAgentPrinterInfo,
  LocalAgentAdapterOptions,
} from './adapters/LocalAgentAdapter';
export type {
  TcpSocketLike,
  TcpSocketFactory,
  DesktopTcpAdapterOptions,
} from './adapters/DesktopTcpAdapter';

// Services - 服务层
export * from './services';

// Device Management - 设备管理
export { DeviceManager, deviceManager, getDeviceManager } from './device/DeviceManager';
export type { BluetoothDevice, ScanOptions, DeviceManagerEvents } from './device/DeviceManager';

export { MultiPrinterManager, multiPrinterManager } from './device/MultiPrinterManager';
export type {
  PrinterConnection,
  MultiConnectOptions,
  BroadcastOptions,
  MultiPrinterManagerEvents,
} from './device/MultiPrinterManager';

// Print Queue - 打印队列
export { PrintQueue, printQueue, getPrintQueue } from './queue';
export type {
  PrintJob,
  PrintJobStatus,
  PrintJobPriority,
  QueueConfig,
  PrintQueueEvents,
} from './queue';

// Offline Cache & WAL Journal - 离线缓存与容灾预写日志
export { OfflineCache, offlineCache, getOfflineCache, WALJournal } from './cache';
export type {
  CachedJob,
  CacheConfig,
  CacheStats,
  WALEntry,
  WALConfig,
  WALStats,
  WALJobStatus,
  WALEvents,
} from './cache';

// Storage - 跨端存储适配器
export {
  MemoryStorageAdapter,
  LocalStorageAdapter,
  TaroStorageAdapter,
  createUniversalStorage,
} from './storage';
export type { IStorageAdapter } from './storage';

// Template Engine - 模板引擎
export { TemplateEngine } from './template/TemplateEngine';
export type {
  TemplateType,
  ReceiptData,
  LabelData,
  TemplateDefinition,
  TemplateElement,
  ValidationResult,
} from './template/TemplateEngine';

// Barcode Generator - 条码生成
export { BarcodeGenerator, BarcodeFormat } from './barcode/BarcodeGenerator';
export type { BarcodeOptions } from './barcode/BarcodeGenerator';

// Text Formatter - 文本格式化
export { TextFormatter, TextAlign } from './formatter/TextFormatter';
export type { TextStyle } from './formatter/TextFormatter';

// Preview Renderer - 打印预览
export { PreviewRenderer } from './preview/PreviewRenderer';
export type { PreviewOptions, PreviewResult } from './preview/PreviewRenderer';

// Encoding - 编码服务
export { EncodingService } from './encoding/EncodingService';
export type { EncodingConfig } from './encoding/EncodingService';

// Utilities - 工具函数
export { Logger, LogLevel } from './utils/logger';
export { Encoding } from './utils/encoding';
export { ImageProcessing } from './utils/image';
export {
  PlatformType,
  detectPlatform,
  isPlatformSupported,
  detectCapabilities,
} from './utils/platform';
export type { CapabilityStatus, PlatformCapabilities } from './utils/platform';
export { crc32 } from './utils/checksum';
export {
  truncateString,
  truncateForLog,
  batchProcess,
  createLimitedLogger,
  generateSummary,
} from './utils/outputLimiter';
export type { TruncateOptions } from './utils/outputLimiter';

// Error handling - 错误处理
export { BluetoothPrintError, ErrorCode, getRecoveryHint } from './errors/BaseError';
export { ConnectionError, ConnectionErrorCode } from './errors/ConnectionError';
export { PrintJobError, PrintJobErrorCode } from './errors/PrintJobError';
export { CommandBuildError, CommandBuildErrorCode } from './errors/CommandBuildError';

// Factory - 工厂模式
export {
  createBluetoothPrinter,
  createWebBluetoothPrinter,
  PrinterFactory,
  type PrinterFactoryOptions,
} from './factory';

// Configuration - 配置
export { DEFAULT_CONFIG, mergeConfig } from './config/PrinterConfig';
export type {
  PrinterConfig,
  AdapterConfig,
  DriverConfig,
  LoggingConfig,
} from './config/PrinterConfig';

export {
  PrinterConfigManager,
  printerConfigManager,
  PRINTER_CONFIG_EXPORT_VERSION,
  LocalStorage,
} from './config/PrinterConfigManager';
export type {
  SavedPrinter,
  GlobalConfig,
  IConfigStorage,
  PrintConfig,
  PrinterConfigSnapshot,
  PrinterConfigImportResult,
} from './config/PrinterConfigManager';

// Plugin System - 插件系统
export { createLoggingPlugin, createRetryPlugin } from './plugins';
export type { Plugin, PluginHooks, PluginOptions, PluginFactory } from './plugins/PluginTypes';

// Types - 类型定义
export * from './types';

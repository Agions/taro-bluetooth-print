# 平台适配器（Adapters）

`taro-bluetooth-print` 通过统一的 `IPrinterAdapter` 抽象屏蔽 **小程序 / 移动端** 与 **PC 浏览器 / 桌面端 / 本地代理** 的底层传输差异。所有适配器均保持 **零新增外部依赖、零顶层副作用**，并从主入口与 `taro-bluetooth-print/adapters` 子路径同步导出。

## 导入

```typescript
import {
  // 小程序 / 移动端
  TaroAdapter,          // 微信小程序（Taro）
  AlipayAdapter,        // 支付宝小程序
  BaiduAdapter,         // 百度智能小程序
  ByteDanceAdapter,     // 字节跳动小程序
  QQAdapter,            // QQ 小程序
  ReactNativeAdapter,   // React Native

  // PC 端多通道
  WebBluetoothAdapter,  // PC 浏览器 / Electron 蓝牙（Web Bluetooth API）
  WebSerialAdapter,     // PC 浏览器串口 / 蓝牙 SPP（Web Serial API）
  WebUSBAdapter,        // 免驱 USB 热敏打印机（WebUSB API）
  LocalAgentAdapter,    // 本地 Node.js 打印代理桥接（WebSocket）
  DesktopTcpAdapter,    // Electron / Tauri / Node.js 局域网 TCP 9100

  // 注册与工厂
  AdapterFactory,
  BaseAdapter,
} from 'taro-bluetooth-print';
```

---

## 能力探测与自动选择

在 PC 与小程序混跑的项目中，建议先通过 `detectCapabilities()` 探测当前运行时能力，再决定使用哪个传输通道：

```typescript
import { detectCapabilities, isPlatformSupported, PlatformType } from 'taro-bluetooth-print';

const caps = detectCapabilities();
console.log(caps.platform);        // PlatformType.WECHAT | WEB | ...
console.log(caps.secureContext);   // 浏览器下是否为 HTTPS / localhost
console.log(caps.webBluetooth);    // { supported: boolean, reason?: string }
console.log(caps.webSerial);       // { supported: boolean, reason?: string }
console.log(caps.webUsb);          // { supported: boolean, reason?: string }
console.log(caps.webSocket);       // { supported: boolean, reason?: string }
console.log(caps.electron, caps.tauri, caps.node);
```

`isPlatformSupported()` 在小程序与 Web 平台下均返回 `true`（仅 `PlatformType.UNKNOWN` 返回 `false`）。

---

## `AdapterFactory`（工厂与运行时注册中心）

`AdapterFactory` 完全保留原有 `create()` 与 `createForPlatform()` 静态方法，并新增可扩展注册接口，方便在单包架构下按需接入自定义或宿主注入适配器。

### API 签名

| 方法 | 说明 |
| :--- | :--- |
| `AdapterFactory.create()` | 根据 `detectPlatform()` 自动创建当前平台适配器 |
| `AdapterFactory.createForPlatform(platform: PlatformType)` | 为指定 `PlatformType` 创建适配器 |
| `AdapterFactory.createByName(name: string)` | 按注册名创建适配器（如 `'web-serial'`、`'local-agent'`） |
| `AdapterFactory.register(name, create, isAvailable?)` | 注册自定义或宿主适配器工厂 |
| `AdapterFactory.unregister(name)` | 注销指定适配器，返回是否成功移除 |
| `AdapterFactory.listRegistered()` | 返回当前已注册的所有适配器名称列表 |

### 内置注册表

| 注册名 | 对应适配器 | 适用环境 |
| :--- | :--- | :--- |
| `wechat` | `TaroAdapter` | 微信小程序 |
| `alipay` | `AlipayAdapter` | 支付宝小程序 |
| `baidu` | `BaiduAdapter` | 百度智能小程序 |
| `bytedance` | `ByteDanceAdapter` | 字节跳动小程序 |
| `qq` | `QQAdapter` | QQ 小程序 |
| `web` / `web-bluetooth` | `WebBluetoothAdapter` | Chrome / Edge / Opera / Electron |
| `react-native` | `ReactNativeAdapter` | React Native |
| `web-serial` | `WebSerialAdapter` | PC 浏览器（USB 转串口 / SPP） |
| `web-usb` | `WebUSBAdapter` | PC 浏览器（免驱 USB 热敏） |
| `local-agent` | `LocalAgentAdapter` | 所有支持 WebSocket 的浏览器（含 Safari / Firefox） |
| `desktop-tcp` | `DesktopTcpAdapter` | Electron / Tauri / Node.js 局域网 TCP 9100 |

```typescript
import { AdapterFactory, BluetoothPrinter } from 'taro-bluetooth-print';

// 小程序：保持原有调用方式不变
const mpPrinter = new BluetoothPrinter(AdapterFactory.create());

// PC：按注册名创建
const serialPrinter = new BluetoothPrinter(AdapterFactory.createByName('web-serial'));

// 自定义适配器注册
AdapterFactory.register('custom-ble', () => new MyCustomAdapter(), () => true);
```

---

## PC 端适配器参考

### `WebBluetoothAdapter`

适用于 Chrome / Edge / Opera 及 Electron 渲染进程（需 HTTPS 或 `localhost` 安全上下文）。

- 自动探测特征值属性：优先使用 `writeValueWithoutResponse`，不支持时自动降级 `writeValueWithResponse` / `writeValue`。
- 严格按 `byteOffset` / `byteLength` 切片 `ArrayBuffer`，避免子视图数据错位。
- 支持 `options.onProgress(sent, total)` 进度回调。

```typescript
import { BluetoothPrinter, WebBluetoothAdapter } from 'taro-bluetooth-print';

const adapter = new WebBluetoothAdapter();
// 必须在用户点击事件内调用
const device = await adapter.requestDevice({ acceptAllDevices: true });
const deviceId = adapter.getDeviceId(device);

const printer = new BluetoothPrinter(adapter);
await printer.connect(deviceId);
await printer.text('Hello PC BLE\n').feed(3).cut().print();
```

### `WebSerialAdapter`

适用于 PC 浏览器通过 USB 转串口线或蓝牙 SPP 虚拟串口连接的热敏打印机。

| 配置项 | 类型 | 默认值 | 说明 |
| :--- | :--- | :--- | :--- |
| `baudRate` | `number` | `9600` | 波特率 |
| `dataBits` | `number` | `8` | 数据位 |
| `stopBits` | `number` | `1` | 停止位 |
| `parity` | `'none' \| 'even' \| 'odd'` | `'none'` | 校验位 |
| `defaultChunkSize` | `number` | `512` | 默认分片大小（字节） |
| `defaultDelay` | `number` | `5` | 分片间隔（ms） |

```typescript
import { BluetoothPrinter, WebSerialAdapter } from 'taro-bluetooth-print';

const adapter = new WebSerialAdapter({ baudRate: 115200 });
const { deviceId } = await adapter.requestPort();

const printer = new BluetoothPrinter(adapter);
await printer.connect(deviceId);
await printer.text('Hello Serial Printer\n').cut().print();
```

### `WebUSBAdapter`

适用于免驱 USB 热敏票据/标签打印机。连接时自动优先选择 USB Printer Class（`interfaceClass === 7`）的 `out` 端点。

| 配置项 | 类型 | 默认值 | 说明 |
| :--- | :--- | :--- | :--- |
| `defaultChunkSize` | `number` | `4096` | 默认分片大小（字节） |
| `defaultDelay` | `number` | `0` | 分片间隔（ms） |

```typescript
import { BluetoothPrinter, WebUSBAdapter } from 'taro-bluetooth-print';

const adapter = new WebUSBAdapter();
const { deviceId } = await adapter.requestDevice();

const printer = new BluetoothPrinter(adapter);
await printer.connect(deviceId);
await printer.text('Hello WebUSB\n').cut().print();
```

### `LocalAgentAdapter`

通过 WebSocket 连接本地 Node.js 打印代理服务，将打印指令转发给操作系统驱动、USB、串口或局域网打印机（兼容 Safari / Firefox 及受限企业浏览器环境）。

| 配置项 | 类型 | 默认值 | 说明 |
| :--- | :--- | :--- | :--- |
| `wsUrl` | `string` | `'ws://127.0.0.1:9101'` | 本地打印代理 WebSocket 地址 |
| `connectTimeoutMs` | `number` | `5000` | 建连超时（ms） |
| `requestTimeoutMs` | `number` | `15000` | 单次请求超时（ms） |
| `webSocketFactory` | `(url: string) => WebSocketLike` | 全局 `WebSocket` | 自定义 WebSocket 实现（Node.js / 测试） |

协议细节详见 [PC 端多通道适配指南](../guide/pc-adaptation.md#local-agent-websocket-协议规范)。

### `DesktopTcpAdapter`

适用于 Electron、Tauri 或 Node.js 环境直连局域网 TCP 热敏打印机（默认端口 `9100`）。通过 `socketFactory` 或 `globalThis.__PRINTER_TCP_BRIDGE__` 注入底层 Socket，**绝不静态引入 Node `net` 模块**，确保浏览器和小程序打包安全。

| 配置项 | 类型 | 默认值 | 说明 |
| :--- | :--- | :--- | :--- |
| `socketFactory` | `() => TcpSocketLike` | 读取全局桥接 | 底层 TCP Socket 工厂 |
| `defaultPort` | `number` | `9100` | 未显式指定端口时的默认端口 |
| `defaultChunkSize` | `number` | `4096` | 默认分片大小（字节） |
| `defaultDelay` | `number` | `0` | 分片间隔（ms） |

`deviceId` 支持 `'192.168.1.100:9100'` 或 `'192.168.1.100'`。

---

## 小程序 / 移动端适配器

### `TaroAdapter`

底层封装 Taro 蓝牙 API，支持微信等 Taro 目标平台。原有调用方式 100% 保持不变。

### `AlipayAdapter` / `BaiduAdapter` / `ByteDanceAdapter` / `QQAdapter`

均继承自 `BaseAdapter` / `MiniProgramAdapter`，已针对各小程序平台的特征值写入与连接状态差异做了兼容处理，且共享严格边界的 `ArrayBuffer` 分片切片。

### `ReactNativeAdapter`

适用于 React Native 环境，已注册到 `AdapterFactory` 的 `'react-native'` 条目中。

---

## 自定义 Adapter

实现 `IPrinterAdapter` 接口（建议继承 `BaseAdapter` 复用校验与状态通知能力）：

```typescript
import type { IPrinterAdapter, IAdapterOptions } from 'taro-bluetooth-print';

class MyAdapter implements IPrinterAdapter {
  async connect(deviceId: string): Promise<void> { /* ... */ }
  async disconnect(deviceId: string): Promise<void> { /* ... */ }
  async write(deviceId: string, buffer: ArrayBuffer, options?: IAdapterOptions): Promise<void> { /* ... */ }
}
```

## 相关文档

- [PC 端多通道适配指南](../guide/pc-adaptation.md) — 浏览器安全上下文、通道选型、代理协议与桌面端桥接
- [项目架构](../guide/architecture.md) — 双端分层设计与核心数据流
- [错误处理](./errors.md) — `ErrorCode` 与 `recoveryHint` 可操作恢复建议
- [BluetoothPrinter](./bluetooth-printer.md) — 主控制器 API

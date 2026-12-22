<div align="center">

<img src="./docs/public/logo.svg" alt="taro-bluetooth-print" width="112" />

# taro-bluetooth-print

**轻量级、高性能的跨端热敏 / 标签打印库**

*完整支持 Taro 多端小程序与 PC 全场景（Web Bluetooth / Web Serial / WebUSB / 本地代理 / 桌面端 TCP 9100），零运行时依赖。*

[![npm version](https://img.shields.io/npm/v/taro-bluetooth-print?style=flat-square&color=4338ca&labelColor=1e1b4b)](https://www.npmjs.com/package/taro-bluetooth-print)
[![downloads](https://img.shields.io/npm/dm/taro-bluetooth-print?style=flat-square&color=6366f1&labelColor=1e1b4b)](https://www.npmjs.com/package/taro-bluetooth-print)
[![bundle size](https://img.shields.io/bundlephobia/minzip/taro-bluetooth-print?style=flat-square&color=0891b2&labelColor=1e1b4b)](https://bundlephobia.com/package/taro-bluetooth-print)
[![license](https://img.shields.io/npm/l/taro-bluetooth-print?style=flat-square&color=4338ca&labelColor=1e1b4b)](./LICENSE)
[![stars](https://img.shields.io/github/stars/Agions/taro-bluetooth-print?style=flat-square&label=Stars)](https://github.com/Agions/taro-bluetooth-print)
[![CI](https://img.shields.io/github/actions/workflow/status/Agions/taro-bluetooth-print/ci.yml?style=flat-square&label=CI)](https://github.com/Agions/taro-bluetooth-print/actions)

[🚀 快速开始](#-快速开始) · [💻 PC 端适配](#-pc-端多通道适配) · [📖 完整文档](https://agions.github.io/taro-bluetooth-print/) · [🏗️ 架构设计](https://agions.github.io/taro-bluetooth-print/guide/architecture) · [💬 讨论](https://agions.github.io/taro-bluetooth-print/guide/discussions)

</div>

---

## ✨ 核心特性

- **双端全覆盖（零破坏兼容 Taro）**
  - **小程序 / 移动端**：微信（`TaroAdapter`）、支付宝、百度、字节跳动、QQ 小程序及 React Native
  - **PC 浏览器**：`WebBluetoothAdapter`、`WebSerialAdapter`（串口 / 蓝牙 SPP）、`WebUSBAdapter`（免驱 USB）
  - **跨浏览器 / 桌面端**：`LocalAgentAdapter`（WebSocket 桥接本地代理/系统驱动）、`DesktopTcpAdapter`（Electron / Tauri 局域网 TCP `9100`）
- **单包导出、零顶层副作用**：无需拆分多个 npm 包，不强绑定 `@tarojs/taro` 或 Node `net` 模块；`OfflineCache` 自动通过 `createUniversalStorage()` 切换 Taro / `localStorage` / 内存存储。
- **八大打印协议驱动**：ESC/POS、TSPL、ZPL、CPCL、STAR、GPrinter、Xprinter、SPRT 全场景覆盖。
- **完备的业务能力栈**：优先级队列（`PrintQueue`）、状态机（`PrintJobManager`）、离线缓存与预写日志（`OfflineCache` / `WALJournal`）、指数退避重试、Cron 调度、模板引擎、插件 Hook 系统。
- **用户友好诊断**：内置 `detectCapabilities()` 能力探测（附带不支持原因）与 `BluetoothPrintError.recoveryHint` 可操作恢复建议。
- **零运行时依赖 & TypeScript 严格模式**：`@tarojs/taro` 仅作为可选 `peerDependency`。

---

## 📦 安装

```bash
# 推荐使用 pnpm
pnpm add taro-bluetooth-print

# npm / yarn
npm install taro-bluetooth-print
yarn add taro-bluetooth-print
```

> **提示**：Taro 小程序项目需已安装 `@tarojs/taro ^3.6.22`；纯 PC Web / Electron / Node.js 项目无需安装 Taro 即可直接引入使用。

---

## 🚀 快速开始

### 1. 小程序（原有方式 100% 保持兼容）

```typescript
import { createBluetoothPrinter } from 'taro-bluetooth-print';

// 自动探测当前平台并返回对应适配器（微信 / 支付宝 / 百度 / 字节 / QQ）
const printer = createBluetoothPrinter();

await printer.connect('device-id-xxx');
await printer
  .text('=== 欢迎光临 ===', 'GBK')
  .feed()
  .text('商品A     x1    ¥10.00', 'GBK')
  .text('合计：            ¥10.00', 'GBK')
  .feed(2)
  .qr('https://example.com', { size: 6 })
  .feed(2)
  .cut()
  .print();

await printer.disconnect();
```

### 2. PC 端多通道适配

先通过 `detectCapabilities()` 探测浏览器/宿主能力，再选择对应通道（浏览器蓝牙/串口/USB 需在按钮点击事件内触发选择）：

```typescript
import {
  BluetoothPrinter,
  WebBluetoothAdapter,
  WebSerialAdapter,
  WebUSBAdapter,
  LocalAgentAdapter,
  DesktopTcpAdapter,
  detectCapabilities,
} from 'taro-bluetooth-print';

const caps = detectCapabilities();

// ① Web Bluetooth（Chrome / Edge / Opera）
if (caps.webBluetooth.supported) {
  const adapter = new WebBluetoothAdapter();
  const device = await adapter.requestDevice({ acceptAllDevices: true });
  const printer = new BluetoothPrinter(adapter);
  await printer.connect(adapter.getDeviceId(device));
  await printer.text('Hello PC BLE\n').cut().print();
} else {
  console.info(caps.webBluetooth.reason);
}

// ② Web Serial（USB 转串口 / 蓝牙 SPP 虚拟串口，默认 512B 分片）
const serialAdapter = new WebSerialAdapter({ baudRate: 9600 });
const { deviceId: serialId } = await serialAdapter.requestPort();

// ③ WebUSB（免驱 USB 热敏机，默认 4KB 分片）
const usbAdapter = new WebUSBAdapter();
const { deviceId: usbId } = await usbAdapter.requestDevice();

// ④ Local Agent（WebSocket 桥接本地代理 / 系统驱动，兼容 Safari / Firefox）
const agentAdapter = new LocalAgentAdapter({ wsUrl: 'ws://127.0.0.1:9101' });

// ⑤ Desktop TCP 9100（Electron / Tauri 注入底层 socketFactory）
const tcpAdapter = new DesktopTcpAdapter({
  socketFactory: () => ({
    connect: (host, port) => window.electronPrinterAPI.tcpConnect(host, port),
    write: data => window.electronPrinterAPI.tcpWrite(data),
    close: () => window.electronPrinterAPI.tcpClose(),
  }),
});
```

详细通道选型、Local Agent WebSocket 协议规范与 Electron/Tauri Preload 桥接示例，请参阅 [PC 端多通道适配指南](https://agions.github.io/taro-bluetooth-print/guide/pc-adaptation)。

---

## 📱 平台与通道支持矩阵

| 端侧 | 平台 / 通道 | 适配器 | 注册名 |
|:---|:---|:---|:---|
| 小程序 | 微信小程序 | `TaroAdapter` | `wechat` |
| 小程序 | 支付宝小程序 | `AlipayAdapter` | `alipay` |
| 小程序 | 百度智能小程序 | `BaiduAdapter` | `baidu` |
| 小程序 | 字节跳动小程序 | `ByteDanceAdapter` | `bytedance` |
| 小程序 | QQ 小程序 | `QQAdapter` | `qq` |
| 移动端 | React Native | `ReactNativeAdapter` | `react-native` |
| PC 浏览器 | Web Bluetooth | `WebBluetoothAdapter` | `web` / `web-bluetooth` |
| PC 浏览器 | Web Serial | `WebSerialAdapter` | `web-serial` |
| PC 浏览器 | WebUSB | `WebUSBAdapter` | `web-usb` |
| PC 跨浏览器 | WebSocket 本地代理 | `LocalAgentAdapter` | `local-agent` |
| PC 桌面端 | 局域网 TCP 9100 | `DesktopTcpAdapter` | `desktop-tcp` |

也支持通过 `AdapterFactory.register(name, factory, isAvailable?)` 注册自定义适配器，并通过 `AdapterFactory.createByName(name)` 创建实例。

---

## 🖨️ 打印机协议驱动

| 协议 | 驱动类 | 适用机型 |
|:---:|:---|:---|
| **ESC/POS** | `EscPosDriver` | 佳博、芯烨、商米、汉印、思普瑞特等热敏票据机 |
| **TSPL** | `TsplDriver` | TSC ME240 / TA210 / TTP-244 等标签机 |
| **ZPL** | `ZplDriver` | Zebra ZD420 / GT800 / ZM400（含 `^GFA` 图像） |
| **CPCL** | `CpclDriver` | HP / 霍尼韦尔等便携标签机 |
| **STAR** | `StarDriver` / `StarPrinter` | STAR TSP100 / TSP700 / TSP800 |

---

## 🏗️ 架构设计

```mermaid
flowchart TB
    App(["应用层：Taro 小程序 / PC Web / Electron / Tauri"])
    subgraph Factory["Factory & Registry"]
        F1["createBluetoothPrinter() / AdapterFactory"]
    end
    subgraph Core["Core"]
        BP["BluetoothPrinter"]
    end
    subgraph Services["Services"]
        CM["ConnectionManager"]
        JM["PrintJobManager / PrintQueue"]
        CB["CommandBuilder / TemplateEngine"]
    end
    subgraph Drivers["Drivers（纯字节流，平台无关）"]
        D["ESC/POS · TSPL · ZPL · CPCL · STAR"]
    end
    subgraph Adapters["Adapters（双端传输层）"]
        MP["Taro / Alipay / Baidu / ByteDance / QQ / RN"]
        PC["WebBluetooth / WebSerial / WebUSB / LocalAgent / DesktopTcp"]
    end
    subgraph Infra["Infrastructure"]
        ST["IStorageAdapter (Taro / localStorage / Memory)"]
        CAP["detectCapabilities()"]
        ER["BluetoothPrintError + recoveryHint"]
    end
    App --> F1 --> BP
    BP --> Services
    Services --> Drivers
    Services --> Adapters
    Services --> ST
    F1 --> CAP
    BP -.throws.-> ER
```

---

## 🛡️ 错误处理（含可操作恢复建议）

所有 SDK 异常统一继承 `BluetoothPrintError`，并自动附带面向用户/开发者的 `recoveryHint`：

```typescript
import { BluetoothPrintError, ErrorCode, getRecoveryHint } from 'taro-bluetooth-print';

try {
  await printer.connect(deviceId);
  await printer.print();
} catch (err) {
  if (err instanceof BluetoothPrintError) {
    console.error(`[${err.code}] ${err.message}`);
    console.info('排查建议：', err.recoveryHint);
  }
}

// 也可独立查询某错误码的默认建议
const hint = getRecoveryHint(ErrorCode.PLATFORM_NOT_SUPPORTED);
```

---

## ⚙️ 传输调优与事件

```typescript
printer.setOptions({
  chunkSize: 20,   // BLE 默认 20B；Serial 默认 512B；USB/TCP 默认 4096B
  delay: 20,       // 分片间隔（ms）
  retries: 3,      // 失败重试次数
});

printer.on('progress', ({ sent, total }) => {
  console.log(`打印进度 ${((sent / total) * 100).toFixed(1)}%`);
});
printer.on('error', err => console.error(err.code, err.message, err.recoveryHint));
printer.on('print-complete', () => console.log('打印完成'));
```

---

## 🔌 插件系统

```typescript
import { createBluetoothPrinter, createLoggingPlugin, createRetryPlugin } from 'taro-bluetooth-print';

const printer = createBluetoothPrinter();
printer.use(createLoggingPlugin({ level: 3 }));
printer.use(createRetryPlugin({ maxRetries: 3, backoffMultiplier: 2 }));
```

---

## 📖 文档导航

| 文档 | 说明 |
|:---|:---|
| [快速开始](https://agions.github.io/taro-bluetooth-print/guide/getting-started) | 5 分钟接入指南 |
| [PC 端多通道适配指南](https://agions.github.io/taro-bluetooth-print/guide/pc-adaptation) | 通道选型、Local Agent 协议与 Electron/Tauri 桥接 |
| [平台适配器 API](https://agions.github.io/taro-bluetooth-print/api/adapters) | 全量适配器与 `AdapterFactory` 注册中心 |
| [错误处理 API](https://agions.github.io/taro-bluetooth-print/api/errors) | `ErrorCode` 与 `recoveryHint` |
| [架构设计](https://agions.github.io/taro-bluetooth-print/guide/architecture) | 双端分层与数据流 |
| [驱动支持](https://agions.github.io/taro-bluetooth-print/guide/drivers) | 打印协议详细说明 |

---

## 🛠️ 开发与验证

```bash
git clone https://github.com/Agions/taro-bluetooth-print.git
cd taro-bluetooth-print
pnpm install
pnpm type-check    # TypeScript 严格类型检查
pnpm lint          # ESLint
pnpm test          # Vitest 单元测试
pnpm build         # 构建产物至 dist/
pnpm docs:dev      # 本地预览 VitePress 文档
```

欢迎提交 Issue 与 PR！请先阅读 [CONTRIBUTING.md](./CONTRIBUTING.md)。

---

## 📄 许可证

[MIT](./LICENSE) · Copyright © 2024-present [Agions](https://github.com/Agions)

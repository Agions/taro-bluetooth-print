# PC 端多通道适配指南

`taro-bluetooth-print` 在 **100% 保留原有 Taro 小程序支持**（微信 / 支付宝 / 百度 / 字节跳动 / QQ）的基础上，提供了完整的 PC 端打印适配能力，覆盖 **PC 浏览器**、**Electron / Tauri 桌面客户端** 与 **本地 Node.js 打印代理服务**。

---

## 1. 架构兼容原则

- **单包导出、零顶层副作用**：无需拆分多个 npm 包，主入口与 `./adapters` 子路径均安全导出 PC 适配器，不会在小程序或纯浏览器构建中引入 Node `net` 或硬绑定 `@tarojs/taro`。
- **存储自动适配**：`OfflineCache` 已接入 `createUniversalStorage()`——在 Taro 小程序内自动走 `TaroStorageAdapter`，在浏览器/Electron 渲染进程走 `LocalStorageAdapter`，在 Node.js 环境走 `MemoryStorageAdapter`。
- **Taro 行为零退化**：原有 `TaroAdapter`、`AdapterFactory.create()`、`BluetoothPrinter` 调用方式保持完全兼容。

---

## 2. 通道选型矩阵

| 运行环境 | 推荐通道 | 适配器 | 典型设备 | 默认分片 |
| :--- | :--- | :--- | :--- | :--- |
| Chrome / Edge / Opera | Web Bluetooth | `WebBluetoothAdapter` | BLE 热敏小票/标签机 | 按 MTU（20B 起） |
| Chrome / Edge / Opera | Web Serial | `WebSerialAdapter` | USB 转串口 / 蓝牙 SPP 虚拟串口 | `512B` |
| Chrome / Edge / Opera | WebUSB | `WebUSBAdapter` | 免驱 USB 热敏打印机 | `4096B` |
| Safari / Firefox / 企业受限环境 | WebSocket 代理 | `LocalAgentAdapter` | 系统驱动 / USB / 串口 / 局域网机 | 按消息帧 |
| Electron / Tauri / Node.js | 局域网 TCP 9100 | `DesktopTcpAdapter` | 以太网 / Wi-Fi 小票与标签机 | `4096B` |

---

## 3. 先做能力探测，再渲染交互按钮

PC 浏览器对蓝牙、串口和 USB 有严格的安全限制：

1. **必须处于安全上下文**：仅 `https://` 或 `http://localhost` / `127.0.0.1` 可用。
2. **必须由用户手势触发**：`requestDevice()` / `requestPort()` 必须在按钮 `click` 回调内调用，不能在页面初始化时静默调用。

```typescript
import { detectCapabilities } from 'taro-bluetooth-print';

const caps = detectCapabilities();

if (!caps.webBluetooth.supported) {
  // 直接向用户展示清晰原因，并引导切换至 LocalAgentAdapter 或更换浏览器
  console.info(caps.webBluetooth.reason);
}
```

---

## 4. `LocalAgentAdapter` WebSocket 协议规范

当需要支持 Safari / Firefox 或调用操作系统原生打印驱动时，可在用户电脑运行一个轻量级本地代理（默认监听 `ws://127.0.0.1:9101`）。

### 请求帧（JSON 文本）

```json
{ "id": "req_1", "action": "listPrinters" }
{ "id": "req_2", "action": "connect", "deviceId": "printer-01" }
{ "id": "req_3", "action": "print", "deviceId": "printer-01", "encoding": "base64", "data": "G0A..." }
{ "id": "req_4", "action": "disconnect", "deviceId": "printer-01" }
```

### 响应帧（JSON 文本）

```json
{ "id": "req_1", "ok": true, "data": [{ "deviceId": "printer-01", "name": "POS-80", "type": "system", "online": true }] }
{ "id": "req_3", "ok": true, "data": { "accepted": true } }
{ "id": "req_3", "ok": false, "error": "Printer offline" }
```

---

## 5. Electron / Tauri 直连局域网 TCP 9100

`DesktopTcpAdapter` 不直接导入 Node 的 `net` 模块，而是通过 **注入工厂函数** 或 **全局桥接对象** 工作。

### 方式 A：构造函数注入 `socketFactory`

```typescript
import { BluetoothPrinter, DesktopTcpAdapter } from 'taro-bluetooth-print';

const adapter = new DesktopTcpAdapter({
  socketFactory: () => ({
    async connect(host, port) {
      await window.electronPrinterAPI.tcpConnect(host, port);
    },
    async write(chunk) {
      await window.electronPrinterAPI.tcpWrite(chunk);
    },
    async close() {
      await window.electronPrinterAPI.tcpClose();
    },
  }),
});

const printer = new BluetoothPrinter(adapter);
await printer.connect('192.168.1.100:9100');
await printer.text('LAN 9100 测试\n').feed(3).cut().print();
```

### 方式 B：Preload 注入全局桥接

```typescript
// preload.ts
(globalThis as any).__PRINTER_TCP_BRIDGE__ = {
  createSocket: () => ({
    connect: (host: string, port: number) => ipcRenderer.invoke('printer:tcp-connect', host, port),
    write: (data: Uint8Array) => ipcRenderer.invoke('printer:tcp-write', data),
    close: () => ipcRenderer.invoke('printer:tcp-close'),
  }),
};

// 渲染进程即可通过 AdapterFactory 自动创建
import { AdapterFactory } from 'taro-bluetooth-print';
const adapter = AdapterFactory.createByName('desktop-tcp');
```

---

## 6. 相关文档

- [平台适配器 API](../api/adapters.md)
- [错误处理 API](../api/errors.md)
- [项目架构](./architecture.md)
